"""Read-only, unauthenticated camera view for the public landing-page map.

Only active cameras, and only what a visitor of Seribu Wajah already sees:
name, location, the newest counted frame and its counts. No stream URLs,
pipeline state or history.
"""
from __future__ import annotations

from flask import Blueprint, Response, current_app
from sqlalchemy import select

from ..errors import ApiError
from ..extensions import db
from ..models import Camera, Detection
from ..pipeline import live_frame
from ..redis_client import get_redis
from ..responses import ok
from ..services.serializers import detection_to_dict

bp = Blueprint("public", __name__, url_prefix="/api/public")


def _active_camera(camera_id: int) -> Camera:
    camera = db.session.get(Camera, camera_id)
    if camera is None or camera.status != "active":
        raise ApiError("Kamera tidak ditemukan.", status=404, code="not_found")
    return camera


def _latest(camera_id: int) -> tuple[dict | None, bool]:
    """Newest counts (live frame first, then the last stored row) and whether a frame image exists."""
    live = live_frame.read(get_redis(current_app.config["REDIS_URL"]), camera_id)
    if live is not None:
        meta, _ = live
        return {k: meta[k] for k in ("timestamp", "car_count", "motorcycle_count", "bus_count",
                                     "truck_count", "total_vehicle")}, True
    row = db.session.scalar(select(Detection).where(Detection.camera_id == camera_id)
                            .order_by(Detection.timestamp.desc()).limit(1))
    if row is None:
        return None, False
    latest = detection_to_dict(row)
    latest.pop("id"), latest.pop("camera_id")
    return latest, False


@bp.get("/cameras")
def cameras():
    rows = db.session.scalars(select(Camera).where(Camera.status == "active").order_by(Camera.id)).all()
    data = []
    for camera in rows:
        latest, has_frame = _latest(camera.id)
        data.append({
            "id": camera.id,
            "name": camera.name,
            "location": camera.location,
            "latest": latest,
            "has_frame": has_frame,
        })
    return ok(data)


@bp.get("/cameras/<int:camera_id>/frame.jpg")
def frame(camera_id: int):
    _active_camera(camera_id)
    live = live_frame.read(get_redis(current_app.config["REDIS_URL"]), camera_id)
    if live is None:
        raise ApiError("Belum ada gambar terbaru dari kamera ini.", status=404, code="no_frame")
    return Response(live[1], mimetype="image/jpeg", headers={"Cache-Control": "no-store"})
