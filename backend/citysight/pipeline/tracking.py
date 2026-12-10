"""Vehicle IDs per camera: nearest predicted position, independent of the YOLO model.

Why not ByteTrack (docs/DECISIONS.md section 16): Seribu Wajah cameras are close
to the road, so a motorcycle near the camera moves about its own width every
0.2 s. At the 3-5 fps a CPU server detects, its box in the next frame no longer
overlaps the last one, and an IoU tracker (ByteTrack) gives no ID to about half
of the vehicles. Here a vehicle is matched by distance instead:

1. Predict where every known vehicle is now: last position + velocity x elapsed
   time. Velocity comes from its positions over the last VELOCITY_WINDOW seconds.
2. Distance between prediction and each new box, in box sizes (1 = one box
   width sideways or one box height up/down), so near and far vehicles are
   judged alike. Pairs farther than TRACK_MAX_DISTANCE (TRACK_MAX_DISTANCE_NEW
   for a vehicle seen once, whose velocity is unknown yet) or whose box height
   changed more than SIZE_RATIO times are impossible.
3. Pair the closest first; every vehicle and every box is used once.
4. A box left over is a new vehicle with a new ID, so every vehicle box gets an
   ID in the frame it is first seen. A vehicle not seen for TRACK_BUFFER_SECONDS
   is forgotten.

Positions are the bottom centre of the box (where the wheels touch the road),
the same point the road zones and counting lines use.

One tracker per camera, not per YOLO thread: the worker has one model per
thread and a camera's frames can land on any of them. The ingest queues at most
one detection task per camera at a time (frame_queue.claim_detection_slot) and
a lock per camera covers the rare overlap, so a camera's frames reach its
tracker one by one, oldest first; an older frame is refused. The tracker
forgets everything after TRACK_RESET_SECONDS without frames (camera or ingest
dropped) and on worker restart (state lives in this process). ID numbers keep
counting up, so an ID is never reused while the process runs.

Only vehicles get IDs; people and bicycles pass through unchanged.
"""
from __future__ import annotations

import logging
import math
import threading
from dataclasses import dataclass, field

from .detector import CATEGORIES

log = logging.getLogger(__name__)
VELOCITY_WINDOW = 1.0  # seconds of positions used for the velocity
SIZE_RATIO = 2.0       # box height may change at most this many times between matches


@dataclass
class _Track:
    id: int
    x: float
    y: float
    w: float
    h: float
    t: float
    history: list[tuple[float, float, float]] = field(default_factory=list)  # (t, x, y)

    def velocity(self) -> tuple[float, float]:
        if len(self.history) < 2:
            return 0.0, 0.0
        (t0, x0, y0), (t1, x1, y1) = self.history[0], self.history[-1]
        return ((x1 - x0) / (t1 - t0), (y1 - y0) / (t1 - t0)) if t1 > t0 else (0.0, 0.0)


def _point(box: list[float]) -> tuple[float, float, float, float]:
    """Bottom centre, width, height."""
    return (box[0] + box[2]) / 2, box[3], box[2] - box[0], box[3] - box[1]


class CameraTracker:
    """Tracking state of one camera. ``update`` adds ``track_id`` to vehicle boxes."""

    def __init__(self, buffer_seconds: float, reset_seconds: float,
                 max_distance: float = 1.5, max_distance_new: float = 2.5):
        self.buffer_seconds = buffer_seconds
        self.reset_seconds = reset_seconds
        self.max_distance = max_distance
        self.max_distance_new = max_distance_new
        self.tracks: list[_Track] = []
        self.next_id = 1
        self.last_at: float | None = None
        self.resets = 0
        self.lock = threading.Lock()

    def accepts(self, captured_at: float) -> bool:
        return self.last_at is None or captured_at > self.last_at

    def _distance(self, track: _Track, box: list[float], t: float) -> float | None:
        x, y, w, h = _point(box)
        if not 1 / SIZE_RATIO <= h / track.h <= SIZE_RATIO:
            return None
        vx, vy = track.velocity()
        dt = t - track.t
        d = math.hypot((x - track.x - vx * dt) / ((w + track.w) / 2),
                       (y - track.y - vy * dt) / ((h + track.h) / 2))
        limit = self.max_distance if len(track.history) >= 2 else self.max_distance_new
        return d if d <= limit else None

    def update(self, captured_at: float, boxes: list[dict]) -> list[dict] | None:
        """Boxes (relative 0..1) with ``track_id`` on every vehicle, or None for a frame
        older than (or as old as) the last one tracked: it is ignored."""
        if not self.accepts(captured_at):
            return None
        t = captured_at
        if self.last_at is not None and t - self.last_at > self.reset_seconds:
            log.info("Tracker reset after %.1fs without frames", t - self.last_at)
            self.tracks, self.resets = [], self.resets + 1
        self.last_at = t

        out = [dict(b) for b in boxes]
        vehicles = [b for b in out if b["category"] in CATEGORIES and b["box"][3] > b["box"][1]]
        pairs = sorted((d, i, j) for i, track in enumerate(self.tracks) for j, b in enumerate(vehicles)
                       if (d := self._distance(track, b["box"], t)) is not None)
        used_tracks: set[int] = set()
        used_boxes: set[int] = set()
        for _, i, j in pairs:
            if i in used_tracks or j in used_boxes:
                continue
            used_tracks.add(i)
            used_boxes.add(j)
            track = self.tracks[i]
            track.x, track.y, track.w, track.h = _point(vehicles[j]["box"])
            track.t = t
            track.history.append((t, track.x, track.y))
            while len(track.history) > 2 and t - track.history[0][0] > VELOCITY_WINDOW:
                track.history.pop(0)
            vehicles[j]["track_id"] = track.id
        for j, b in enumerate(vehicles):
            if j not in used_boxes:
                x, y, w, h = _point(b["box"])
                self.tracks.append(_Track(self.next_id, x, y, w, h, t, [(t, x, y)]))
                b["track_id"] = self.next_id
                self.next_id += 1
        self.tracks = [tr for tr in self.tracks if t - tr.t <= self.buffer_seconds]
        return out


_trackers: dict[int, CameraTracker] = {}
_trackers_lock = threading.Lock()


def make_tracker(config) -> CameraTracker:
    return CameraTracker(config["TRACK_BUFFER_SECONDS"], config["TRACK_RESET_SECONDS"],
                         config["TRACK_MAX_DISTANCE"], config["TRACK_MAX_DISTANCE_NEW"])


def tracker_for(config, camera_id: int) -> CameraTracker:
    with _trackers_lock:
        tracker = _trackers.get(camera_id)
        if tracker is None:
            tracker = _trackers[camera_id] = make_tracker(config)
        return tracker


def reset() -> None:
    """Test hook."""
    with _trackers_lock:
        _trackers.clear()
