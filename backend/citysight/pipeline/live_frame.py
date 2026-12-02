"""Newest detected frame per camera, for live views (Redis hash ``camera:live:{id}``).

The worker overwrites it after every detection with the JPEG and the boxes
it counted, so a viewer can draw exactly what the system counted without
running YOLO again. It holds one frame per camera and expires when the
pipeline stops.

When YOLO runs less often than frames are captured (DETECTION_INTERVAL_SECONDS
> 0), the ingest also keeps every captured frame as a preview
(camera:preview:{id}). read() then returns the newest preview with the boxes
of the last detection, so the live view keeps the capture rate.
"""
from __future__ import annotations

import json
import logging

import redis

log = logging.getLogger(__name__)
TTL_SECONDS = 30
PREVIEW_TTL_SECONDS = 10
# Boxes older than this are not drawn on a newer preview (worker stopped or far behind).
BOX_MAX_LAG_SECONDS = 3.0


def live_key(camera_id: int) -> str:
    return f"camera:live:{camera_id}"


def preview_key(camera_id: int) -> str:
    return f"camera:preview:{camera_id}"


def publish(client: redis.Redis, camera_id: int, jpeg: bytes, event: dict, boxes: list[dict],
            ttl: int = TTL_SECONDS, frame_at: float | None = None) -> None:
    """``event`` is the realtime detection event (counts, timestamp, stored).
    ``frame_at`` is the capture time (epoch seconds) of the detected frame.

    ``ttl`` must outlast the gap between frames, or one-shot mode (one frame
    about every minute) leaves the live view empty half the time.
    """
    meta = {**event, "boxes": boxes}
    if frame_at is not None:
        meta["frame_at"] = frame_at
    try:
        pipe = client.pipeline(transaction=True)
        pipe.hset(live_key(camera_id), mapping={"meta": json.dumps(meta), "jpeg": jpeg})
        pipe.expire(live_key(camera_id), ttl)
        pipe.execute()
    except redis.RedisError as exc:  # the live view is optional; detection goes on
        log.warning("Cannot store live frame for camera %s: %s", camera_id, exc)


def publish_preview(client: redis.Redis, camera_id: int, jpeg: bytes, captured_at: float,
                    ttl: int = PREVIEW_TTL_SECONDS) -> None:
    try:
        pipe = client.pipeline(transaction=True)
        pipe.hset(preview_key(camera_id), mapping={"at": captured_at, "jpeg": jpeg})
        pipe.expire(preview_key(camera_id), ttl)
        pipe.execute()
    except redis.RedisError as exc:
        log.warning("Cannot store preview frame for camera %s: %s", camera_id, exc)


def read(client: redis.Redis, camera_id: int) -> tuple[dict, bytes] | None:
    """Newest frame to show, with the boxes and counts of the last detection.

    ``meta["frame_at"]`` is the capture time of the returned image. When that is
    a preview newer than the detection, ``meta["boxes_at"]`` is the capture time
    of the detected frame.
    """
    pipe = client.pipeline(transaction=False)
    pipe.hmget(live_key(camera_id), ["meta", "jpeg"])
    pipe.hmget(preview_key(camera_id), ["at", "jpeg"])
    (meta, jpeg), (preview_at, preview_jpeg) = pipe.execute()
    if not meta or not jpeg:
        return None
    meta = json.loads(meta)
    detected_at = meta.get("frame_at")
    if detected_at is not None and preview_at and preview_jpeg and float(preview_at) > detected_at:
        meta["boxes_at"] = detected_at
        meta["frame_at"] = float(preview_at)
        if meta["frame_at"] - detected_at > BOX_MAX_LAG_SECONDS:
            meta["boxes"] = []
        return meta, preview_jpeg
    return meta, jpeg
