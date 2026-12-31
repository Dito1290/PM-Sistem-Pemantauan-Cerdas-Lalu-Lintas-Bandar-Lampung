"""Hourly aggregation and statistics queries.

Definitions (documented in docs/DATABASE_DESIGN.md):
* avg_vehicle      - mean of detections.total_vehicle for the camera/hour
                     (average number of vehicles visible per processed frame)
* max_vehicle      - highest total_vehicle seen in a single frame that hour
* total_detections - number of detection rows (processed frames) that hour

These are per-frame visibility statistics, not counts of unique vehicles.

Aggregation is idempotent: each run recomputes the hour from ``detections``
and upserts on (camera_id, hour_bucket), so re-running never duplicates or
double-adds. Rows for cameras that no longer have detections in that hour
are removed so the table always mirrors the source data.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone

from flask import current_app
from sqlalchemy import text

from ..extensions import db
from ..timeutil import floor_hour, previous_full_hour, utcnow

log = logging.getLogger(__name__)

_UPSERT = text("""
    INSERT INTO hourly_stats (camera_id, hour_bucket, avg_vehicle, max_vehicle, total_detections, computed_at)
    SELECT d.camera_id, :hour, AVG(d.total_vehicle)::double precision, MAX(d.total_vehicle), COUNT(*), now()
    FROM detections d
    WHERE d.timestamp >= :hour AND d.timestamp < :hour_end
      AND (CAST(:camera_id AS integer) IS NULL OR d.camera_id = :camera_id)
    GROUP BY d.camera_id
    ON CONFLICT (camera_id, hour_bucket) DO UPDATE SET
        avg_vehicle = EXCLUDED.avg_vehicle,
        max_vehicle = EXCLUDED.max_vehicle,
        total_detections = EXCLUDED.total_detections,
        computed_at = now()
""")

_PRUNE = text("""
    DELETE FROM hourly_stats h
    WHERE h.hour_bucket = :hour
      AND (CAST(:camera_id AS integer) IS NULL OR h.camera_id = :camera_id)
      AND NOT EXISTS (
          SELECT 1 FROM detections d
          WHERE d.camera_id = h.camera_id AND d.timestamp >= :hour AND d.timestamp < :hour_end
      )
""")


def aggregate_hour(hour: datetime, camera_id: int | None = None) -> int:
    """Recompute one hour bucket. Returns the number of camera rows written."""
    if hour.tzinfo is None:
        raise ValueError("hour must be timezone-aware")
    hour = floor_hour(hour)
    params = {"hour": hour, "hour_end": hour + timedelta(hours=1), "camera_id": camera_id}
    try:
        written = db.session.execute(_UPSERT, params).rowcount
        db.session.execute(_PRUNE, params)
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise
    log.info("Aggregated hour %s (camera=%s): %s row(s)", hour.isoformat(), camera_id or "all", written)
    return written


def aggregate_recent(now: datetime | None = None, lookback_hours: int | None = None) -> list[str]:
    """Aggregate the last N completed hours (covers late rows and missed runs)."""
    lookback = lookback_hours or current_app.config["HOURLY_AGGREGATION_LOOKBACK_HOURS"]
    last = previous_full_hour(now)
    hours = [last - timedelta(hours=i) for i in range(lookback)][::-1]
    for hour in hours:
        aggregate_hour(hour)
    return [h.isoformat() for h in hours]


def aggregate_range(start: datetime, end: datetime) -> int:
    """Backfill every hour in [start, end). Returns hours processed."""
    hour = floor_hour(start)
    count = 0
    while hour < end:
        aggregate_hour(hour)
        hour += timedelta(hours=1)
        count += 1
    return count


def hourly_stats(camera_id: int, start: datetime, end: datetime):
    from sqlalchemy import select

    from ..models import HourlyStat

    return list(db.session.scalars(
        select(HourlyStat)
        .where(HourlyStat.camera_id == camera_id, HourlyStat.hour_bucket >= floor_hour(start),
               HourlyStat.hour_bucket < end)
        .order_by(HourlyStat.hour_bucket)
    ))


def daily_stats(camera_id: int, start: date, end: date) -> list[dict]:
    """Daily recap (FR-05) derived exactly from hourly_stats.

    Days follow REPORT_TIMEZONE (WIB). avg_vehicle is weighted by
    total_detections so it equals the mean over all frames of that day.
    """
    from zoneinfo import ZoneInfo

    from ..timeutil import aware

    tz = ZoneInfo(current_app.config["REPORT_TIMEZONE"])
    # Grouped in Python so it runs on PostgreSQL and on the SQLite of ./jalankan.sh.
    # Local days start at most 14 h from UTC midnight; pad the range, then filter exactly.
    since = datetime.combine(start, datetime.min.time(), timezone.utc) - timedelta(days=1)
    until = datetime.combine(end, datetime.min.time(), timezone.utc) + timedelta(days=2)
    days: dict[date, dict] = {}
    for h in hourly_stats(camera_id, since, until):
        day = aware(h.hour_bucket).astimezone(tz).date()
        if not start <= day <= end:
            continue
        d = days.setdefault(day, {"weighted": 0.0, "max": 0, "n": 0, "hours": 0})
        d["weighted"] += float(h.avg_vehicle) * h.total_detections
        d["max"] = max(d["max"], int(h.max_vehicle))
        d["n"] += int(h.total_detections)
        d["hours"] += 1
    return [
        {
            "date": day.isoformat(),
            "avg_vehicle": round(d["weighted"] / d["n"], 2) if d["n"] else 0.0,
            "max_vehicle": d["max"],
            "total_detections": d["n"],
            "hours_with_data": d["hours"],
        }
        for day, d in sorted(days.items())
    ]


def summary(camera_ids: list[int]) -> dict:
    """System-wide overview for the dashboard."""
    if not camera_ids:
        return {"latest": {}, "last_hour": {}, "last_24h": {}}
    from sqlalchemy import func, select

    from ..models import Detection, HourlyStat

    now = utcnow()
    # Portable SQL (PostgreSQL and the SQLite of ./jalankan.sh).
    newest = (
        select(Detection.camera_id, func.max(Detection.timestamp).label("ts"))
        .where(Detection.camera_id.in_(camera_ids))
        .group_by(Detection.camera_id)
        .subquery()
    )
    latest = db.session.execute(
        select(Detection.camera_id, Detection.timestamp, Detection.car_count,
               Detection.motorcycle_count, Detection.bus_count, Detection.truck_count,
               Detection.total_vehicle)
        .join(newest, (Detection.camera_id == newest.c.camera_id) & (Detection.timestamp == newest.c.ts))
    ).mappings()
    last_hour = db.session.execute(
        select(Detection.camera_id, func.avg(Detection.total_vehicle).label("avg_vehicle"),
               func.max(Detection.total_vehicle).label("max_vehicle"),
               func.count().label("total_detections"))
        .where(Detection.camera_id.in_(camera_ids), Detection.timestamp >= now - timedelta(hours=1))
        .group_by(Detection.camera_id)
    ).mappings()
    last_day = db.session.execute(
        select(HourlyStat.camera_id,
               (func.sum(HourlyStat.avg_vehicle * HourlyStat.total_detections)
                / func.sum(HourlyStat.total_detections)).label("avg_vehicle"),
               func.max(HourlyStat.max_vehicle).label("max_vehicle"),
               func.sum(HourlyStat.total_detections).label("total_detections"))
        .where(HourlyStat.camera_id.in_(camera_ids),
               HourlyStat.hour_bucket >= floor_hour(now) - timedelta(hours=24))
        .group_by(HourlyStat.camera_id)
    ).mappings()

    def _agg(row):
        return {
            "avg_vehicle": round(float(row["avg_vehicle"]), 2),
            "max_vehicle": int(row["max_vehicle"]),
            "total_detections": int(row["total_detections"]),
        }

    from ..timeutil import isoformat

    return {
        "latest": {
            row["camera_id"]: {
                "timestamp": isoformat(row["timestamp"]),
                "car_count": row["car_count"],
                "motorcycle_count": row["motorcycle_count"],
                "bus_count": row["bus_count"],
                "truck_count": row["truck_count"],
                "total_vehicle": row["total_vehicle"],
            }
            for row in latest
        },
        "last_hour": {row["camera_id"]: _agg(row) for row in last_hour},
        "last_24h": {row["camera_id"]: _agg(row) for row in last_day},
    }


def local_today() -> date:
    from zoneinfo import ZoneInfo

    return datetime.now(timezone.utc).astimezone(ZoneInfo(current_app.config["REPORT_TIMEZONE"])).date()
