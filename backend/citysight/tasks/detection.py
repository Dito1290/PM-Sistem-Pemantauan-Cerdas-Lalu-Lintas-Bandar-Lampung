"""Celery task: count vehicles in the newest buffered frame of one camera.

Every frame is detected and sent to the live dashboard (SSE), but only the
first frame of each DETECTION_SAVE_INTERVAL_SECONDS bucket per camera is
stored in PostgreSQL (advisor: one row per camera per minute). 0 stores all.
"""
from __future__ import annotations

import logging
import time
from collections import Counter
from dataclasses import replace
from datetime import datetime, timezone

import redis
from celery import shared_task
from flask import current_app
from sqlalchemy.exc import IntegrityError, OperationalError

from ..extensions import db
from ..pipeline import camera_state, frame_queue, line_counter, live_frame, people_on_road, stopped_vehicle, tracking
from ..pipeline.detector import ModelConfigError, ModelUnavailable, get_detector
from ..redis_client import get_redis
from ..services import anomaly_service, traffic_service
from ..services.detection_service import save_detection
from ..services.realtime import publish_detection
from ..services.serializers import detection_to_dict
from ..timeutil import isoformat

log = logging.getLogger(__name__)
DETECT_TASK = "citysight.detect_latest_frame"
_MODEL_ERROR_LOG_INTERVAL = 60.0
_last_model_error_log = 0.0


def decode_jpeg(jpeg: bytes):
    import cv2
    import numpy as np

    image = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Cannot decode JPEG frame")
    return image


@shared_task(name=DETECT_TASK, ignore_result=True)
def detect_latest_frame(camera_id: int) -> dict | None:
    """Process at most one frame; failures are logged and never re-raised so a
    bad frame or a missing model cannot crash the worker or the API."""
    config = current_app.config
    client = get_redis(config["REDIS_URL"])
    try:
        frame = frame_queue.take_latest(client, camera_id)
        if frame is None:
            return None
        if frame.discarded:
            camera_state.touch(client, camera_id, frames_discarded=frame.discarded)
        if frame.age > config["FRAME_MAX_AGE_SECONDS"]:
            camera_state.touch(client, camera_id, frames_stale=1)
            log.warning("Camera %s: dropped stale frame (%.1fs old)", camera_id, frame.age)
            return None

        tracker = tracking.tracker_for(config, camera_id) if config["TRACKING_ENABLED"] else None
        if tracker is not None and not tracker.accepts(frame.captured_at):
            camera_state.touch(client, camera_id, frames_stale=1)
            log.warning("Camera %s: dropped frame older than the last one tracked", camera_id)
            return None
        image = decode_jpeg(frame.jpeg)
        counts, boxes = get_detector(config).detect_with_boxes(image)
        ignored = stopped_vehicle.zones_from(config["ANOMALY_ZONES_FILE"]).ignored(camera_id)
        if ignored:
            kept = stopped_vehicle.drop_ignored(boxes, ignored)
            dropped = Counter(b["category"] for b in boxes) - Counter(b["category"] for b in kept)
            counts = replace(counts, **{c: getattr(counts, c) - n for c, n in dropped.items() if hasattr(counts, c)})
            boxes = kept
        line_counts = None
        if tracker is not None:
            with tracker.lock:
                tracked = tracker.update(frame.captured_at, boxes)
            if tracked is None:  # another task tracked a newer frame meanwhile
                camera_state.touch(client, camera_id, frames_stale=1)
                return None
            boxes = tracked
            line_counts = _count_lines(config, camera_id, frame.captured_at, boxes)
        captured_at = datetime.fromtimestamp(frame.captured_at, tz=timezone.utc)
        save_interval = config["DETECTION_SAVE_INTERVAL_SECONDS"]
        if not _claim_save_slot(client, camera_id, frame.captured_at, save_interval):
            event = _live_event(camera_id, captured_at, counts)
            if line_counts:
                event["line_counts"] = line_counts
            live_frame.publish(client, camera_id, frame.jpeg, event, boxes, _live_ttl(config), frame.captured_at)
            publish_detection(client, event)
            _check_stopped(config, camera_id, captured_at, boxes, frame.jpeg)
            return event
        try:
            detection = save_detection(camera_id, captured_at, counts)
        except OperationalError:
            _release_save_slot(client, camera_id, frame.captured_at, save_interval)  # next frame retries
            raise
        if detection is None:  # same frame already stored (retry)
            return None
        event = {**detection_to_dict(detection), "stored": True}
        if line_counts:
            event["line_counts"] = line_counts
        live_frame.publish(client, camera_id, frame.jpeg, event, boxes, _live_ttl(config), frame.captured_at)
        publish_detection(client, event)
        _check_density(camera_id, detection, frame.jpeg)
        _check_stopped(config, camera_id, captured_at, boxes, frame.jpeg)
        try:
            client.hset(camera_state.state_key(camera_id), mapping={"last_inference_error": ""})
        except redis.RedisError:
            pass
        return event
    except (ModelUnavailable, ModelConfigError) as exc:
        global _last_model_error_log
        if time.monotonic() - _last_model_error_log >= _MODEL_ERROR_LOG_INTERVAL:
            _last_model_error_log = time.monotonic()
            log.error("Camera %s: model not usable (frames are dropped until fixed): %s", camera_id, exc)
        _record_inference_error(client, camera_id, str(exc))
    except IntegrityError as exc:
        db.session.rollback()
        log.warning("Camera %s: detection rejected by DB (camera removed?): %s", camera_id, exc.orig)
    except OperationalError:
        db.session.rollback()
        log.error("Camera %s: database unavailable, detection dropped", camera_id)
        _record_inference_error(client, camera_id, "database unavailable")
    except Exception as exc:  # noqa: BLE001
        db.session.rollback()
        log.exception("Camera %s: detection failed", camera_id)
        _record_inference_error(client, camera_id, exc.__class__.__name__)
    finally:
        try:
            frame_queue.release_detection_slot(client, camera_id)
        except redis.RedisError:
            pass
    return None


def _claim_save_slot(client, camera_id: int, captured_at: float, interval: float) -> bool:
    """True for the first frame of this camera in its time bucket (atomic across workers).

    If Redis cannot answer, the frame is stored: a few extra rows are better
    than a gap in the history.
    """
    if interval <= 0:
        return True
    try:
        return bool(client.set(_save_key(camera_id, captured_at, interval), 1, nx=True, ex=int(interval * 2) + 1))
    except redis.RedisError:
        return True


def _release_save_slot(client, camera_id: int, captured_at: float, interval: float) -> None:
    if interval <= 0:
        return
    try:
        client.delete(_save_key(camera_id, captured_at, interval))
    except redis.RedisError:
        pass


def _save_key(camera_id: int, captured_at: float, interval: float) -> str:
    return f"camera:saved:{camera_id}:{int(captured_at // interval)}"


def _live_ttl(config) -> int:
    """Keep the live frame until well after the next one is due (one-shot mode: ~1 per minute)."""
    return max(live_frame.TTL_SECONDS, int(config["FRAME_INTERVAL_SECONDS"] * 4))


def _live_event(camera_id: int, captured_at: datetime, counts) -> dict:
    """Same shape as a stored detection, for frames that are only shown live."""
    return {
        "id": None,
        "camera_id": camera_id,
        "timestamp": isoformat(captured_at),
        "car_count": counts.car,
        "motorcycle_count": counts.motorcycle,
        "bus_count": counts.bus,
        "truck_count": counts.truck,
        "total_vehicle": counts.total,
        "stored": False,
    }


def _count_lines(config, camera_id: int, t: float, boxes: list[dict]) -> dict | None:
    """Feed the tracked boxes to the camera's counting lines and store the crossings. Returns
    today's IN/OUT counts per line and vehicle category (for the live view), or None without lines."""
    try:
        lines = stopped_vehicle.zones_from(config["ANOMALY_ZONES_FILE"]).lines(camera_id)
        if not lines:
            return None
        counter = line_counter.counter_for(config, camera_id)
        with counter.lock:
            day = traffic_service.local_midnight(t, config["REPORT_TIMEZONE"])
            if counter.day != day:  # first frame of this worker or of a new day
                counter.day, counter.totals = day, _stored_totals(camera_id, day)
            crossings = counter.update(t, boxes, lines)
            for c in crossings:
                log.info("Camera %s: %s %s line %s (track %s, %s)", camera_id, c["category"],
                         c["direction"], c["line_id"], c["track_id"], c["confidence"])
            totals = {line: {d: dict(c) for d, c in per_direction.items()}
                      for line, per_direction in counter.totals.items()}
    except Exception:  # noqa: BLE001 - counting must never stop detection
        log.exception("Camera %s: line counting failed", camera_id)
        return None
    if crossings:
        try:
            traffic_service.save_crossings(camera_id, crossings)
        except Exception:  # noqa: BLE001 - these crossings are lost for the statistics, still in the log above
            db.session.rollback()
            log.exception("Camera %s: %s crossing(s) not stored", camera_id, len(crossings))
    return totals


def _stored_totals(camera_id: int, since: datetime) -> dict:
    try:
        return traffic_service.totals_since(camera_id, since)
    except Exception:  # noqa: BLE001 - the live view then starts at zero
        db.session.rollback()
        log.exception("Camera %s: cannot read today's counts", camera_id)
        return {}


def _check_density(camera_id: int, detection, jpeg: bytes) -> None:
    """The detection is already stored; an anomaly failure must not undo it."""
    try:
        anomaly_service.evaluate_density(camera_id, detection.timestamp, detection.total_vehicle, jpeg)
    except Exception:  # noqa: BLE001
        db.session.rollback()
        log.exception("Camera %s: anomaly check failed", camera_id)


def _check_stopped(config, camera_id: int, captured_at: datetime, boxes: list[dict], jpeg: bytes) -> None:
    """Every detected frame feeds the live monitors (stopped vehicle, people on the
    road) of its camera. Cameras without a road zone are not checked."""
    try:
        zones = stopped_vehicle.zones_from(config["ANOMALY_ZONES_FILE"])
        zone = zones.get(camera_id)
        if zone is None:
            return
        from zoneinfo import ZoneInfo

        disabled = zones.disabled(camera_id, captured_at.astimezone(ZoneInfo(config["REPORT_TIMEZONE"])).time())
        t = captured_at.timestamp()
        vehicles = [b for b in boxes if b["category"] not in ("person", "bicycle")]
        min_height = config["ANOMALY_MIN_BOX_HEIGHT"]
        if "stopped_vehicle" not in disabled:
            monitor, created = stopped_vehicle.monitor_for(camera_id, config["ANOMALY_STOPPED_SECONDS"], min_height)
            with monitor.lock:
                stopped = monitor.update(t, vehicles, zone)
                anomaly_service.evaluate_stopped(camera_id, captured_at, stopped, monitor,
                                                 monitor_created=created, photo_jpeg=jpeg)
        if config.get("YOLO_PERSON_CLASS") and "people_on_road" not in disabled:
            people, created = people_on_road.monitor_for(
                camera_id, config["ANOMALY_PEOPLE_MIN"], config["ANOMALY_PEOPLE_SECONDS"], min_height)
            with people.lock:
                report = people.update(t, boxes, zone)
                anomaly_service.evaluate_people(camera_id, captured_at, report, people,
                                                monitor_created=created, photo_jpeg=jpeg)
    except Exception:  # noqa: BLE001
        db.session.rollback()
        log.exception("Camera %s: live anomaly check failed", camera_id)


def _record_inference_error(client, camera_id: int, message: str) -> None:
    try:
        client.hset(camera_state.state_key(camera_id), mapping={"last_inference_error": message[:300]})
    except redis.RedisError:
        pass
