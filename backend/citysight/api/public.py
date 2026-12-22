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
from ..pipeline.line_counter import display_name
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
    """Text on a tag in ``color`` just above (x, y): white on dark colors, else black.
    Returns the tag's top edge."""
    import cv2

    scale = max(0.45, image.shape[1] / 1600) * size
    (w, h), base = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, scale, 2)
    top = max(0, y - h - base - 4)
    x = max(0, min(x, image.shape[1] - w - 6))  # keep the whole tag inside the picture
    cv2.rectangle(image, (x, top), (x + w + 6, top + h + base + 4), color, -1)
    dark = 0.11 * color[0] + 0.59 * color[1] + 0.30 * color[2] < 90
    cv2.putText(image, text, (x + 3, top + h + 2), cv2.FONT_HERSHEY_SIMPLEX, scale,
                (255, 255, 255) if dark else (0, 0, 0), 2, cv2.LINE_AA)
    return top


# One color per counting line (BGR), none of them a box color. The same color marks
# the line's row in the panel, so the counts do not have to sit on the road.
_LINE_COLORS = ((110, 230, 90), (190, 110, 255), (225, 215, 70), (250, 150, 175))
_CATEGORY_NAMES = {"motorcycle": "motor", "car": "mobil", "bus": "bus", "truck": "truk"}


def _panel_rows(lines: list[dict], totals: dict | None) -> list[tuple[str, str, str, str]]:
    """(name, IN total, OUT total, 'n motor  n mobil' of both directions) per line."""
    rows = []
    for line in lines:
        name = display_name({"id": line["id"]})  # the line itself, not its group
        if totals is None:  # no counting here (scripts/atur_zona.py): names only
            rows.append((name, "", "", ""))
            continue
        count = totals.get(line["id"], {})
        in_, out = count.get("in", {}), count.get("out", {})
        detail = "  ".join(f"{in_.get(c, 0) + out.get(c, 0)} {label}" for c, label in _CATEGORY_NAMES.items()
                           if in_.get(c) or out.get(c))
        rows.append((name, str(sum(in_.values())), str(sum(out.values())), detail))
    return rows


def _draw_panel(image, lines: list[dict], totals: dict | None) -> None:
    """Dark see-through table with the counts, top left under the camera's clock."""
    import cv2

    rows = _panel_rows(lines, totals)
    k = image.shape[1] / 1280
    font = cv2.FONT_HERSHEY_DUPLEX

    def width(text: str, size: float) -> int:
        return cv2.getTextSize(text, font, size * k, 1)[0][0]

    def write(text: str, x: float, y: float, size: float, color) -> None:
        cv2.putText(image, text, (round(x), round(y)), font, size * k, color, 1, cv2.LINE_AA)

    names = max(width(r[0], 0.55) for r in rows)
    col = 58 * k  # width of the IN and of the OUT column
    left, top = 14 * k, 40 * k
    inner = names + (2 * col if totals is not None else 0)
    inner = max([inner] + [width(r[3], 0.42) for r in rows])
    head = 24 * k if totals is not None else 6 * k
    heights = [(44 if r[3] else 27) * k for r in rows]
    x2, y2 = round(left + 40 * k + inner), round(top + head + sum(heights) + 4 * k)
    area = image[round(top):y2, round(left):x2]
    area[:] = (area * 0.2 + 12).astype(area.dtype)

    x, right, y = left + 28 * k, x2 - 12 * k, top + head
    if totals is not None:
        for text, edge in (("IN", right - col), ("OUT", right)):
            write(text, edge - width(text, 0.42), top + 18 * k, 0.42, (205, 205, 205))
    for i, ((name, in_, out, detail), height) in enumerate(zip(rows, heights)):
        cv2.circle(image, (round(left + 14 * k), round(y + 13 * k)), max(2, round(5 * k)),
                   _LINE_COLORS[i % len(_LINE_COLORS)], -1, cv2.LINE_AA)
        write(name, x, y + 19 * k, 0.55, (255, 255, 255))
        write(in_, right - col - width(in_, 0.55), y + 19 * k, 0.55, (255, 255, 255))
        write(out, right - width(out, 0.55), y + 19 * k, 0.55, (255, 255, 255))
        if detail:
            write(detail, x, y + 36 * k, 0.42, (205, 205, 205))
        y += height


def draw_lines(image, lines: list[dict], totals: dict | None = None) -> None:
    """Counting lines, each with an arrow towards its IN side and IN/OUT written beside
    it, and one panel with the counts of all lines."""
    import cv2

    if not lines:
        return
    height, width = image.shape[:2]
    k = width / 1280
    thin = max(1, round(2 * k))
    for i, line in enumerate(lines):
        color = _LINE_COLORS[i % len(_LINE_COLORS)]
        (x1, y1), (x2, y2) = [(round(x * width), round(y * height)) for x, y in (line["p1"], line["p2"])]
        dx, dy = x2 - x1, y2 - y1
        norm = max(1.0, (dx * dx + dy * dy) ** 0.5)
        nx, ny = (-dy / norm, dx / norm) if line["in_direction"] == "right" else (dy / norm, -dx / norm)
        mx, my = (x1 + x2) // 2, (y1 + y2) // 2
        tip = (round(mx + nx * 30 * k), round(my + ny * 30 * k))
        for stroke, shade in ((thin + 2, (30, 30, 30)), (thin, color)):  # dark edge: visible on any road
            cv2.line(image, (x1, y1), (x2, y2), shade, stroke, cv2.LINE_AA)
            cv2.arrowedLine(image, (mx, my), tip, shade, stroke, cv2.LINE_AA, tipLength=0.4)
        for end in ((x1, y1), (x2, y2)):
            cv2.circle(image, end, max(2, round(4 * k)), color, -1, cv2.LINE_AA)
        # "IN" past the arrow tip, "OUT" on the other side: crossing towards a word counts as it
        for text, away in (("IN", 46), ("OUT", -26)):
            (w, h), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_DUPLEX, 0.5 * k, 1)
            org = (round(mx + nx * away * k - w / 2), round(my + ny * away * k + h / 2))
            for stroke, shade in ((max(3, round(4 * k)), (30, 30, 30)), (1, color)):
                cv2.putText(image, text, org, cv2.FONT_HERSHEY_DUPLEX, 0.5 * k, shade, stroke, cv2.LINE_AA)
    _draw_panel(image, lines, totals)


def _draw_boxes(jpeg: bytes, boxes: list[dict], camera_id: int, line_counts: dict | None = None) -> bytes:
    """Draw the counting lines (if set) and the boxes already counted (``live_frame``
    stores them) onto the image. The road zone is not drawn: it only matters to the
    anomaly checks and covered the road the viewer wants to see."""
    import cv2
    import numpy as np

    image = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        return jpeg
    height, width = image.shape[:2]
    for b in boxes:
        x1, y1, x2, y2 = b["box"]
        color = _BOX_COLORS.get(b["category"], (255, 255, 255))
        cv2.rectangle(image, (int(x1 * width), int(y1 * height)), (int(x2 * width), int(y2 * height)),
                      color, 2)
        if "track_id" in b:  # vehicle ID from the tracker (pipeline/tracking.py)
            _draw_label(image, str(b["track_id"]), int(x1 * width), int(y1 * height), color, 0.6)
    # last, so no box or ID covers the counts
    draw_lines(image, zones_from(current_app.config["ANOMALY_ZONES_FILE"]).lines(camera_id), line_counts or {})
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
