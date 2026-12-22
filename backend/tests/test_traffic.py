"""Traffic volume (stage 3): crossings stored, counted per 15 minutes, read per hour."""
from __future__ import annotations

import json
import time
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from citysight.extensions import db
from citysight.models import TrafficCount, VehicleCrossing
from citysight.pipeline import line_counter, stopped_vehicle, tracking
from citysight.services import traffic_service
from citysight.tasks.detection import _count_lines

H = datetime(2026, 12, 22, 7, 0, tzinfo=timezone.utc)
LINE = {"id": "a", "p1": [0.0, 0.5], "p2": [1.0, 0.5], "in_direction": "right"}


def crossing(minute, line="a", track=1, direction="in", category="car"):
    return {"line_id": line, "track_id": track, "direction": direction, "category": category,
            "confidence": 0.8, "crossed_at": (H + timedelta(minutes=minute)).timestamp()}


def test_counts_follow_crossings_and_a_repeat_is_not_counted_twice(ctx, make_camera):
    camera_id = make_camera()
    batch = [crossing(1), crossing(14, track=2), crossing(15, track=3), crossing(16, track=4, category="motorcycle")]
    assert traffic_service.save_crossings(camera_id, batch) == 4
    assert traffic_service.save_crossings(camera_id, batch) == 0
    counts = {(r.bucket_start.minute, r.category): r.vehicle_count for r in db.session.scalars(select(TrafficCount))}
    assert counts == {(0, "car"): 2, (15, "car"): 1, (15, "motorcycle"): 1}
    assert db.session.scalar(select(func.count()).select_from(VehicleCrossing)) == 4


def test_failed_batch_stores_nothing(ctx, make_camera):
    camera_id = make_camera()
    with pytest.raises(Exception):
        traffic_service.save_crossings(camera_id, [crossing(1), crossing(2, track=2, category="person")])
    db.session.rollback()
    assert db.session.scalar(select(func.count()).select_from(VehicleCrossing)) == 0
    assert db.session.scalar(select(func.count()).select_from(TrafficCount)) == 0


@pytest.fixture
def zones(app, tmp_path):
    for module in (tracking, line_counter, stopped_vehicle):
        module.reset()
    path = tmp_path / "zones.json"
    app.config["ANOMALY_ZONES_FILE"] = str(path)
    yield path
    app.config["ANOMALY_ZONES_FILE"] = ""
    for module in (tracking, line_counter, stopped_vehicle):
        module.reset()


def test_volume_api_adds_up_a_group(app, client, operator_headers, make_camera, zones):
    camera_id = make_camera()
    zones.write_text(json.dumps({str(camera_id): {"lines": [
        {**LINE, "id": "masuk_unila", "group": "Masuk Unila"}, {**LINE, "id": "masuk_unila_2", "group": "Masuk Unila"},
        {**LINE, "id": "keluar_unila"}]}}))
    with app.app_context():
        traffic_service.save_crossings(camera_id, [
            crossing(5, "masuk_unila"), crossing(50, "masuk_unila_2", 2, category="motorcycle"),
            crossing(61, "masuk_unila", 3), crossing(6, "garis_lama", 4, "out")])
    url = f"/api/cameras/{camera_id}/stats/volume"
    data = client.get(f"{url}?from=2026-12-22T07:30:00Z&to=2026-12-22T09:00:00Z", headers=operator_headers).get_json()["data"]
    assert data["lines"] == [{"name": "Masuk Unila", "line_ids": ["masuk_unila", "masuk_unila_2"]},
                             {"name": "Keluar Unila", "line_ids": ["keluar_unila"]},
                             {"name": "Garis Lama", "line_ids": ["garis_lama"]}]
    rows = {(datetime.fromisoformat(r["hour_bucket"]), r["line"], r["direction"]): r for r in data["hourly"]}
    first = rows[(H, "Masuk Unila", "in")]
    assert (first["car"], first["motorcycle"], first["bus"], first["truck"], first["total"]) == (1, 1, 0, 0, 2)
    assert rows[(H + timedelta(hours=1), "Masuk Unila", "in")]["total"] == 1
    assert len(rows) == 3
    assert client.get(url).status_code == 401
    assert client.get("/api/cameras/999/stats/volume", headers=operator_headers).status_code == 404


def _drive(app, camera_id, start, track_id=1):
    for i, y in enumerate((0.3, 0.4, 0.55, 0.65)):
        box = {"track_id": track_id, "category": "car", "conf": 0.9, "box": [0.45, y - 0.1, 0.55, y]}
        totals = _count_lines(app.config, camera_id, start + i * 0.2, [box])
    return totals


def test_live_totals_survive_a_restart_and_start_over_at_midnight(app, ctx, make_camera, zones):
    camera_id = make_camera()
    zones.write_text(json.dumps({str(camera_id): {"lines": [LINE]}}))
    noon = H.timestamp()
    assert _drive(app, camera_id, noon) == {"a": {"in": {"car": 1}, "out": {}}}
    line_counter.reset()  # worker restarted
    assert _drive(app, camera_id, noon + 60) == {"a": {"in": {"car": 2}, "out": {}}}
    next_day = datetime(2026, 12, 22, 17, 0, 5, tzinfo=timezone.utc).timestamp()  # 00:00:05 WIB
    assert _drive(app, camera_id, next_day, track_id=2) == {"a": {"in": {"car": 1}, "out": {}}}


def test_counting_goes_on_when_the_database_fails(app, ctx, make_camera, zones, monkeypatch):
    camera_id = make_camera()
    zones.write_text(json.dumps({str(camera_id): {"lines": [LINE]}}))

    def down(*args):
        raise RuntimeError("db down")

    monkeypatch.setattr(traffic_service, "save_crossings", down)
    monkeypatch.setattr(traffic_service, "totals_since", down)
    assert _drive(app, camera_id, time.time()) == {"a": {"in": {"car": 1}, "out": {}}}
