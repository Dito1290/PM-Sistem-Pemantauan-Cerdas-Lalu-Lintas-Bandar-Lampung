"""Counting lines (pipeline/line_counter.py), their zones-file format and the worker wiring."""
from __future__ import annotations

import json
import time

import pytest

from citysight.pipeline import frame_queue, line_counter, live_frame, stopped_vehicle, tracking
from citysight.pipeline.detector import VehicleDetector, set_detector
from citysight.tasks.detection import detect_latest_frame

from .fakes import FakeYolo
from .test_pipeline import CLASS_NAMES, jpeg

# Horizontal line from left to right; "right" of p1->p2 is the lower half of the image.
LINE = {"id": "A", "p1": [0.2, 0.5], "p2": [0.8, 0.5], "in_direction": "right"}


def at(track_id, x, y, category="car"):
    """A box whose bottom centre (wheels) is at (x, y)."""
    return {"category": category, "conf": 0.8, "track_id": track_id, "box": [x - 0.05, y - 0.1, x + 0.05, y]}


def run(path, dt=0.2, category="car"):
    """Feed one vehicle through the points of ``path`` (one frame every ``dt`` s); return
    all crossings. The default hysteresis, 0.35 s, is 2 frames at 5 fps and 1 at 3 fps."""
    counter = line_counter.LineCounter(0.35)
    crossings = []
    for i, (x, y) in enumerate(path):
        crossings += counter.update(i * dt, [at(1, x, y, category)], [LINE])
    return crossings


def test_direction_follows_the_in_side():
    down = run([(0.5, 0.3), (0.5, 0.45), (0.5, 0.55), (0.5, 0.7)])
    up = run([(0.5, 0.7), (0.5, 0.55), (0.5, 0.45), (0.5, 0.3)])
    assert [c["direction"] for c in down] == ["in"] and [c["direction"] for c in up] == ["out"]
    assert down[0]["crossed_at"] == pytest.approx(0.4)  # first frame on the new side, not when confirmed


def test_passing_beside_the_end_of_the_line_does_not_count():
    assert run([(0.9, 0.3), (0.9, 0.45), (0.9, 0.55), (0.9, 0.7)]) == []


def test_hysteresis_follows_the_frame_rate():
    approach = [(0.5, 0.3), (0.5, 0.35), (0.5, 0.4), (0.5, 0.45), (0.5, 0.55)]  # one frame past the line
    assert run(approach, dt=0.2) == []        # 5 fps: one frame on the new side is not enough
    assert len(run(approach, dt=0.33)) == 1   # 3 fps: it is
    assert run([(0.5, 0.48), (0.5, 0.52), (0.5, 0.48), (0.5, 0.52), (0.5, 0.48)]) == []  # jitter


def test_each_vehicle_counts_once_per_line():
    path = [(0.5, 0.3), (0.5, 0.6), (0.5, 0.7), (0.5, 0.4), (0.5, 0.3), (0.5, 0.6), (0.5, 0.7)]
    assert len(run(path)) == 1


def test_category_is_the_most_frequent_label():
    counter = line_counter.LineCounter(0.0)
    labels = ["car", "truck", "truck", "truck"]
    crossings = []
    for i, label in enumerate(labels):
        crossings += counter.update(i * 0.2, [at(1, 0.5, 0.3 if i < 3 else 0.7, label)], [LINE])
    assert crossings[0]["category"] == "truck"


def test_forgotten_vehicles_are_dropped():
    counter = line_counter.LineCounter(0.35, forget_seconds=3.0)
    counter.update(0.0, [at(1, 0.5, 0.3)], [LINE])
    counter.update(5.0, [at(2, 0.5, 0.3)], [LINE])
    assert set(counter.vehicles) == {2}


def test_zones_file_lines(tmp_path):
    path = tmp_path / "zones.json"
    path.write_text(json.dumps({"7": {"lines": [LINE]}}))
    assert stopped_vehicle.Zones(str(path)).lines(7) == [LINE]
    path.write_text(json.dumps({"7": {"lines": [{**LINE, "in_direction": "up"}]}}))
    assert stopped_vehicle.Zones(str(path)).lines(7) == []  # bad file: logged, nothing counted


@pytest.fixture
def counting(app, tmp_path):
    for module in (tracking, line_counter, stopped_vehicle):
        module.reset()
    zones = tmp_path / "zones.json"
    app.config.update(TRACKING_ENABLED=True, ANOMALY_ZONES_FILE=str(zones))
    yield zones
    app.config.update(TRACKING_ENABLED=False, ANOMALY_ZONES_FILE="")
    for module in (tracking, line_counter, stopped_vehicle):
        module.reset()


def test_worker_counts_a_vehicle_driving_over_the_line(counting, redis_client, make_camera):
    camera_id = make_camera()
    counting.write_text(json.dumps({str(camera_id): {"lines": [LINE]}}))
    model = FakeYolo()
    set_detector(VehicleDetector(model, CLASS_NAMES, confidence=0.25, iou=0.5))
    now = time.time() - 2
    for i, y in enumerate((0.3, 0.4, 0.55, 0.65)):  # a car driving down over the line at 5 fps
        model.detections = [(2, 0.9, [0.45, y - 0.1, 0.55, y])]
        frame_queue.push_frame(redis_client, camera_id, now + i * 0.2, jpeg(), 10)
        detect_latest_frame.apply(args=[camera_id]).get()
    meta = json.loads(redis_client.hget(live_frame.live_key(camera_id), "meta"))
    assert meta["line_counts"] == {"A": {"in": {"car": 1}, "out": {}}}


def test_overlay_panel_sums_per_line_and_draws():
    import numpy as np

    from citysight.api.public import _panel_rows, draw_lines

    lines = [{"id": "masuk_unila", "p1": [0.7, 0.5], "p2": [0.8, 0.9], "in_direction": "left"},
             {"id": "kiri", "p1": [0.1, 0.5], "p2": [0.4, 0.5], "in_direction": "right"}]
    totals = {"masuk_unila": {"in": {"motorcycle": 3, "car": 1}, "out": {"car": 2}}}
    assert _panel_rows(lines, totals) == [("Masuk Unila", "4", "2", "3 motor  3 mobil"), ("Kiri", "0", "0", "")]
    assert _panel_rows(lines, None)[0] == ("Masuk Unila", "", "", "")

    for size, counts in (((720, 1280, 3), totals), ((90, 160, 3), totals), ((720, 1280, 3), None)):
        image = np.full(size, 128, np.uint8)
        draw_lines(image, lines, counts)
        assert (image != 128).any()
    untouched = np.full((90, 160, 3), 128, np.uint8)
    draw_lines(untouched, [], {})
    assert (untouched == 128).all()


def test_ignored_box_is_not_counted_but_a_vehicle_beside_it_is(counting, redis_client, make_camera):
    camera_id = make_camera()
    kerb = [0.73, 0.52, 0.77, 0.56]
    counting.write_text(json.dumps({str(camera_id): {"ignore": [kerb], "lines": [LINE]}}))
    model = FakeYolo()
    set_detector(VehicleDetector(model, CLASS_NAMES, confidence=0.25, iou=0.5))
    now = time.time() - 2
    for i, (box, expected) in enumerate(((kerb, 1), ([0.75, 0.52, 0.79, 0.56], 2))):
        model.detections = [(2, 0.7, box), (2, 0.4, [0.2, 0.2, 0.3, 0.3])]
        frame_queue.push_frame(redis_client, camera_id, now + i * 0.2, jpeg(), 10)
        event = detect_latest_frame.apply(args=[camera_id]).get()
        assert (event["car_count"], event["total_vehicle"]) == (expected, expected)
        assert len(json.loads(redis_client.hget(live_frame.live_key(camera_id), "meta"))["boxes"]) == expected
