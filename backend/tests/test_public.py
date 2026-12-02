"""Public, unauthenticated camera view for the landing-page map."""
from __future__ import annotations

from datetime import datetime, timezone

from citysight.extensions import db
from citysight.models import Detection
from citysight.pipeline import live_frame

EVENT = {"timestamp": "2026-11-30T06:00:00Z", "car_count": 2, "motorcycle_count": 3,
         "bus_count": 0, "truck_count": 1, "total_vehicle": 6, "stored": True}


def test_lists_active_cameras_without_login_or_stream_url(client, make_camera, redis_client):
    live_id = make_camera(name="CAM-01")
    make_camera(name="CAM-02", status="inactive", url="rtsp://cctv.example.test/stream2")
    live_frame.publish(redis_client, live_id, b"jpeg-bytes", EVENT, [])

    res = client.get("/api/public/cameras")
    assert res.status_code == 200
    data = res.get_json()["data"]
    assert [c["name"] for c in data] == ["CAM-01"]
    assert data[0]["has_frame"] is True
    assert data[0]["latest"]["total_vehicle"] == 6
    assert "stream_url" not in data[0]


def test_falls_back_to_last_stored_detection(client, app, make_camera):
    camera_id = make_camera()
    with app.app_context():
        db.session.add(Detection(camera_id=camera_id, timestamp=datetime(2026, 11, 30, 6, tzinfo=timezone.utc),
                                 car_count=1, motorcycle_count=0, bus_count=0, truck_count=0, total_vehicle=1))
        db.session.commit()
    data = client.get("/api/public/cameras").get_json()["data"][0]
    assert data["has_frame"] is False
    assert data["latest"]["car_count"] == 1 and "id" not in data["latest"]


def test_frame_returns_jpeg_only_for_active_cameras(client, make_camera, redis_client):
    active = make_camera()
    inactive = make_camera(name="Off", status="inactive", url="rtsp://cctv.example.test/stream2")
    assert client.get(f"/api/public/cameras/{active}/frame.jpg").status_code == 404  # no frame yet
    live_frame.publish(redis_client, active, b"jpeg-bytes", EVENT, [])
    live_frame.publish(redis_client, inactive, b"jpeg-bytes", EVENT, [])

    res = client.get(f"/api/public/cameras/{active}/frame.jpg")
    assert res.status_code == 200 and res.mimetype == "image/jpeg" and res.data == b"jpeg-bytes"
    assert client.get(f"/api/public/cameras/{inactive}/frame.jpg").status_code == 404


def test_stream_pushes_frame_as_mjpeg_part(client, make_camera, redis_client):
    camera_id = make_camera()
    live_frame.publish(redis_client, camera_id, b"jpeg-bytes", EVENT, [])

    res = client.get(f"/api/public/cameras/{camera_id}/stream.mjpg", buffered=False)
    assert res.status_code == 200
    assert res.mimetype == "multipart/x-mixed-replace"
    part = next(res.response)
    assert part.startswith(b"--frame\r\nContent-Type: image/jpeg\r\n")
    assert part.endswith(b"\r\n\r\njpeg-bytes\r\n")
    res.close()


def test_live_frame_ttl_is_configurable(redis_client):
    live_frame.publish(redis_client, 1, b"x", EVENT, [], ttl=120)
    assert 60 < redis_client.ttl(live_frame.live_key(1)) <= 120
