"""Vehicle IDs per camera (pipeline/tracking.py) and their use in the detection task."""
from __future__ import annotations

import json
import time

import pytest

from citysight.pipeline import frame_queue, live_frame, tracking
from citysight.pipeline.detector import VehicleDetector, set_detector
from citysight.tasks.detection import detect_latest_frame

from .fakes import FakeYolo
from .test_pipeline import CLASS_NAMES, jpeg


def car(x, y=0.5, conf=0.9, category="car", w=0.1):
    return {"category": category, "conf": conf, "box": [x, y, x + w, y + 0.1]}


def make(buffer_seconds=2.0, reset_seconds=10.0):
    return tracking.CameraTracker(buffer_seconds, reset_seconds)


@pytest.fixture(autouse=True)
def _fresh_trackers():
    tracking.reset()
    yield
    tracking.reset()


def test_moving_vehicles_keep_their_ids():
    t = make()
    ids = []
    for i in range(10):  # two cars at 5 fps, one moving a full box width per frame (IoU 0)
        out = t.update(100 + i * 0.2, [car(0.05 + 0.1 * i, 0.2), car(0.5 + 0.01 * i, 0.6)])
        ids.append(tuple(b["track_id"] for b in out))
    assert len(set(ids)) == 1 and len(set(ids[0])) == 2


def test_every_vehicle_gets_an_id_at_once_but_people_do_not():
    out = make().update(1.0, [car(0.1), car(0.5, category="person"), car(0.7, category="bicycle")])
    assert out[0]["track_id"] == 1 and "track_id" not in out[1] and "track_id" not in out[2]


def test_far_jump_or_size_change_is_a_new_vehicle():
    t = make()
    first = t.update(0.0, [car(0.1)])[0]["track_id"]
    assert t.update(0.2, [car(0.6)])[0]["track_id"] != first  # 5 box widths away
    t = make()
    first = t.update(0.0, [car(0.1)])[0]["track_id"]
    taller = {"category": "car", "conf": 0.9, "box": [0.1, 0.3, 0.2, 0.6]}  # same spot, 3 times taller
    assert t.update(0.2, [taller])[0]["track_id"] != first


def test_frame_not_newer_than_the_last_tracked_is_refused():
    t = make()
    assert t.update(10.0, [car(0.1)]) is not None
    assert t.update(9.5, [car(0.1)]) is None
    assert t.update(10.0, [car(0.1)]) is None
    assert t.update(10.2, [car(0.1)]) is not None


def test_gap_resets_tracks_without_reusing_ids():
    t = make(reset_seconds=10.0)
    first = t.update(0.0, [car(0.1)])[0]["track_id"]
    after = t.update(30.0, [car(0.1)])[0]["track_id"]
    assert after > first and t.resets == 1


def test_lost_vehicle_is_forgotten_after_the_buffer():
    t = make(buffer_seconds=2.0)
    first = t.update(0.0, [car(0.1)])[0]["track_id"]
    t.update(1.0, [])
    assert t.update(1.8, [car(0.1)])[0]["track_id"] == first
    t.update(4.0, [])
    assert t.update(4.2, [car(0.1)])[0]["track_id"] != first


@pytest.fixture
def tracking_on(app):
    app.config["TRACKING_ENABLED"] = True
    model = FakeYolo([(2, 0.9, [0.1, 0.4, 0.2, 0.5]), (3, 0.8, [0.6, 0.4, 0.65, 0.5])])
    set_detector(VehicleDetector(model, CLASS_NAMES, confidence=0.25, iou=0.5))
    yield
    app.config["TRACKING_ENABLED"] = False


def _run(redis_client, camera_id, captured_at):
    frame_queue.push_frame(redis_client, camera_id, captured_at, jpeg(), 10)
    return detect_latest_frame.apply(args=[camera_id]).get()


def test_task_sends_track_ids_to_the_live_view(tracking_on, redis_client, make_camera):
    camera_id = make_camera()
    now = time.time()
    assert _run(redis_client, camera_id, now - 0.4) is not None
    assert _run(redis_client, camera_id, now - 0.2) is not None
    meta = json.loads(redis_client.hget(live_frame.live_key(camera_id), "meta"))
    assert sorted(b["track_id"] for b in meta["boxes"]) == [1, 2]


def test_task_drops_a_frame_older_than_the_last_tracked(tracking_on, redis_client, make_camera):
    camera_id = make_camera()
    now = time.time()
    assert _run(redis_client, camera_id, now - 0.2) is not None
    assert _run(redis_client, camera_id, now - 1.0) is None
