"""Read-only, unauthenticated camera view for the public landing-page map.

Only active cameras, and only what a visitor of Seribu Wajah already sees:
name, location, the newest counted frame and its counts. No stream URLs,
pipeline state or history.
"""
from __future__ import annotations

import time

from flask import Blueprint, Response, current_app, stream_with_context
from sqlalchemy import select

from ..errors import ApiError
from ..extensions import db
from ..models import Camera, Detection
from ..pipeline import live_frame
from ..pipeline.stopped_vehicle import zones_from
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


# BGR (OpenCV order), one color per category so the overlay also tells what was counted.
_BOX_COLORS = {
    "car": (255, 0, 0),         # blue
    "motorcycle": (255, 255, 255),  # white
    "bus": (0, 255, 255),       # yellow
    "truck": (0, 140, 255),     # orange
    "person": (0, 0, 255),      # red
    "bicycle": (255, 255, 0),   # cyan
}


def _draw_label(image, text: str, x: int, y: int, color, size: float = 1.0) -> int:
    """Black text on a tag in ``color`` just above (x, y). Returns the tag's top edge."""
    import cv2

    scale = max(0.45, image.shape[1] / 1600) * size
    (w, h), base = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, scale, 2)
    top = max(0, y - h - base - 4)
    x = max(0, min(x, image.shape[1] - w - 6))  # keep the whole tag inside the picture
    cv2.rectangle(image, (x, top), (x + w + 6, top + h + base + 4), color, -1)
    cv2.putText(image, text, (x + 3, top + h + 2), cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), 2, cv2.LINE_AA)
    return top


_LINE_COLOR = (255, 0, 255)  # magenta: stands out from the box colours
_CATEGORY_NAMES = {"motorcycle": "motor", "car": "mobil", "bus": "bus", "truck": "truk"}


def _count_text(line_id: str, direction: str, per_category: dict[str, int]) -> str:
    """'kanan IN 36: 20 motor, 14 mobil, 2 truk' (categories with no vehicle are left out)."""
    parts = [f"{per_category[c]} {name}" for c, name in _CATEGORY_NAMES.items() if per_category.get(c)]
    text = f"{line_id} {direction.upper()} {sum(per_category.values())}"
    return f"{text}: {', '.join(parts)}" if parts else text


def draw_lines(image, lines: list[dict], totals: dict | None = None) -> None:
    """Counting lines, an arrow towards the IN side, and the IN/OUT counts per vehicle
    category of each line (two tags above the line's start)."""
    import cv2

    height, width = image.shape[:2]
    for line in lines:
        (x1, y1), (x2, y2) = [(round(x * width), round(y * height)) for x, y in (line["p1"], line["p2"])]
        cv2.line(image, (x1, y1), (x2, y2), _LINE_COLOR, 3, cv2.LINE_AA)
        dx, dy = x2 - x1, y2 - y1
        norm = max(1.0, (dx * dx + dy * dy) ** 0.5)
        nx, ny = (-dy / norm, dx / norm) if line["in_direction"] == "right" else (dy / norm, -dx / norm)
        mx, my = (x1 + x2) // 2, (y1 + y2) // 2
        cv2.arrowedLine(image, (mx, my), (round(mx + nx * 45), round(my + ny * 45)), _LINE_COLOR, 3,
                        cv2.LINE_AA, tipLength=0.35)
        count = (totals or {}).get(line["id"], {})
        top = _draw_label(image, _count_text(line["id"], "out", count.get("out", {})), x1, y1, _LINE_COLOR, 0.85)
        _draw_label(image, _count_text(line["id"], "in", count.get("in", {})), x1, top, _LINE_COLOR, 0.85)


def _draw_boxes(jpeg: bytes, boxes: list[dict], camera_id: int, line_counts: dict | None = None) -> bytes:
    """Draw the counting lines (if set) and the boxes already counted (``live_frame``
    stores them) onto the image. The road zone is not drawn: it only matters to the
    anomaly checks and covered the road the viewer wants to see."""
    import cv2
    import numpy as np

    image = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        return jpeg
    draw_lines(image, zones_from(current_app.config["ANOMALY_ZONES_FILE"]).lines(camera_id), line_counts)
    height, width = image.shape[:2]
    for b in boxes:
        x1, y1, x2, y2 = b["box"]
        color = _BOX_COLORS.get(b["category"], (255, 255, 255))
        cv2.rectangle(image, (int(x1 * width), int(y1 * height)), (int(x2 * width), int(y2 * height)),
                      color, 2)
        if "track_id" in b:  # vehicle ID from the tracker (pipeline/tracking.py)
            _draw_label(image, str(b["track_id"]), int(x1 * width), int(y1 * height), color)
    ok_, buffer = cv2.imencode(".jpg", image)
    return buffer.tobytes() if ok_ else jpeg


@bp.get("/cameras/<int:camera_id>/frame.jpg")
def frame(camera_id: int):
    _active_camera(camera_id)
    live = live_frame.read(get_redis(current_app.config["REDIS_URL"]), camera_id)
    if live is None:
        raise ApiError("Belum ada gambar terbaru dari kamera ini.", status=404, code="no_frame")
    meta, jpeg = live
    return Response(_draw_boxes(jpeg, meta.get("boxes") or [], camera_id, meta.get("line_counts")),
                    mimetype="image/jpeg",
                    headers={"Cache-Control": "no-store"})


# One live stream pushes frames over a single connection, so the browser swaps
# them with no flicker (unlike polling frame.jpg, which re-downloads each time).
_STREAM_BOUNDARY = "frame"
_STREAM_POLL_SECONDS = 0.15  # read Redis a bit faster than the 0.2 s capture


@bp.get("/cameras/<int:camera_id>/stream.mjpg")
def stream(camera_id: int):
    """MJPEG (multipart/x-mixed-replace) live view: the newest counted frame with
    its boxes, pushed as it changes. Meant for the one camera the user is watching."""
    _active_camera(camera_id)
    redis = get_redis(current_app.config["REDIS_URL"])

    @stream_with_context
    def frames():
        boundary = f"--{_STREAM_BOUNDARY}\r\n".encode()
        last_sent = None
        while True:
            live = live_frame.read(redis, camera_id)
            if live is not None:
                meta, jpeg = live
                stamp = meta.get("frame_at") or meta.get("timestamp")
                if stamp != last_sent:  # only push when a new frame arrived
                    last_sent = stamp
                    img = _draw_boxes(jpeg, meta.get("boxes") or [], camera_id, meta.get("line_counts"))
                    yield (boundary + b"Content-Type: image/jpeg\r\n"
                           + f"Content-Length: {len(img)}\r\n\r\n".encode()
                           + img + b"\r\n")
            time.sleep(_STREAM_POLL_SECONDS)

    return Response(frames(),
                    mimetype=f"multipart/x-mixed-replace; boundary={_STREAM_BOUNDARY}",
                    headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
