"""Traffic volume: storing line crossings and reading the counts back.

Unlike ``detections`` (vehicles visible in one frame), every vehicle is counted
once per line, so these numbers are volume.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert

from ..extensions import db
from ..models import TrafficCount, VehicleCrossing
from ..pipeline.line_counter import display_name
from ..timeutil import floor_hour, isoformat

BUCKET_SECONDS = 15 * 60
CATEGORIES = ("car", "motorcycle", "bus", "truck")


def save_crossings(camera_id: int, crossings: list[dict]) -> int:
    """Store crossings and add them to their 15-minute counts, all or nothing.
    A crossing that is already stored is not counted again. Returns the number stored."""
    stored = 0
    for c in crossings:
        at = c["crossed_at"]
        new_id = db.session.execute(
            insert(VehicleCrossing)
            .values(camera_id=camera_id, line_id=c["line_id"], track_id=c["track_id"], direction=c["direction"],
                    category=c["category"], confidence=c["confidence"],
                    crossed_at=datetime.fromtimestamp(at, tz=timezone.utc))
            .on_conflict_do_nothing(constraint="uq_vehicle_crossings_event")
            .returning(VehicleCrossing.id)).scalar()
        if new_id is None:
            continue
        stored += 1
        count = insert(TrafficCount).values(
            camera_id=camera_id, line_id=c["line_id"], direction=c["direction"], category=c["category"],
            bucket_start=datetime.fromtimestamp(at // BUCKET_SECONDS * BUCKET_SECONDS, tz=timezone.utc),
            vehicle_count=1)
        db.session.execute(count.on_conflict_do_update(
            index_elements=TrafficCount.__table__.primary_key.columns,
            set_={"vehicle_count": TrafficCount.vehicle_count + 1}))
    db.session.commit()
    return stored


def totals_since(camera_id: int, start: datetime) -> dict[str, dict[str, dict[str, int]]]:
    """{line_id: {"in": {category: n}, "out": {category: n}}}, the shape LineCounter.totals has."""
    totals: dict = {}
    for line_id, direction, category, n in db.session.execute(
            select(TrafficCount.line_id, TrafficCount.direction, TrafficCount.category,
                   func.sum(TrafficCount.vehicle_count))
            .where(TrafficCount.camera_id == camera_id, TrafficCount.bucket_start >= start)
            .group_by(TrafficCount.line_id, TrafficCount.direction, TrafficCount.category)):
        totals.setdefault(line_id, {"in": {}, "out": {}})[direction][category] = int(n)
    return totals


def hourly_volume(camera_id: int, start: datetime, end: datetime, lines: list[dict]) -> dict:
    """Vehicles per hour and direction. Lines with the same ``group`` in the zones file
    are added up under that name; every configured line is listed, also without traffic."""
    names = {line["id"]: display_name(line) for line in lines}
    members: dict[str, list[str]] = {}
    for line_id, name in names.items():
        members.setdefault(name, []).append(line_id)
    rows: dict[tuple, dict] = {}
    for hour, line_id, direction, category, n in db.session.execute(text("""
            SELECT date_trunc('hour', bucket_start, 'UTC') AS hour, line_id, direction, category, SUM(vehicle_count)
            FROM traffic_counts
            WHERE camera_id = :camera_id AND bucket_start >= :start AND bucket_start < :end
            GROUP BY hour, line_id, direction, category ORDER BY hour, line_id, direction
    """), {"camera_id": camera_id, "start": floor_hour(start), "end": end}):
        name = names.get(line_id) or display_name({"id": line_id})  # line since renamed or removed
        if line_id not in members.setdefault(name, []):
            members[name].append(line_id)
        row = rows.setdefault((hour, name, direction), {
            "hour_bucket": isoformat(hour), "line": name, "direction": direction,
            **{c: 0 for c in CATEGORIES}, "total": 0})
        row[category] += int(n)
        row["total"] += int(n)
    return {"lines": [{"name": name, "line_ids": ids} for name, ids in members.items()],
            "hourly": list(rows.values())}


def local_midnight(t: float, tz: str) -> datetime:
    from zoneinfo import ZoneInfo

    return datetime.fromtimestamp(t, tz=ZoneInfo(tz)).replace(hour=0, minute=0, second=0, microsecond=0)
