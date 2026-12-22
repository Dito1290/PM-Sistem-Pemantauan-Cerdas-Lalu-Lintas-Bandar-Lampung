"""Vehicle volume: count each tracked vehicle once when it crosses a counting line.

Lines are drawn per camera in the zones file (scripts/atur_zona.py --garis):

    {"<camera_id>": {"areas": [...], "lines": [
        {"id": "ke_kota", "p1": [x, y], "p2": [x, y], "in_direction": "left"}]}}

Coordinates are relative to the frame (0..1). ``in_direction`` is the side of the
line, seen from p1 towards p2, that vehicles going "in" end up on ("left" or
"right"); crossing the other way is "out". Lines with the same optional "group"
("group": "Masuk Unila") are added up under that name in the volume statistics.

A vehicle (one track_id, pipeline/tracking.py) is counted on a line when:

1. its reference point, the bottom centre of its box (where the wheels touch the
   road), moves to the other side of the line (sign of the cross product);
2. the step from its last position on the old side to its first position on the
   new side passes through the line segment itself, not beyond its ends;
3. it stays on the new side for about LINE_HYSTERESIS_SECONDS (turned into frames
   from the camera's measured frame rate, at least one), so a box that jitters on
   the line is not counted. A fixed number of frames does not work: 2 frames suit
   5 fps, but at 3 fps fast vehicles leave the picture first (DECISIONS.md section 17);
4. it has not been counted on that line before (once per track_id per line).

The category is the label the vehicle carried most often so far (YOLO can call a
pickup "car" in one frame and "truck" in the next); the confidence is the mean.
A vehicle the tracker has forgotten is forgotten here too.

Known limitation: the Seribu Wajah cameras are PTZ. When a camera turns or zooms,
the line no longer lies on the same spot of the road and counts are wrong until
the line is drawn again.
"""
from __future__ import annotations

import threading
from collections import Counter
from dataclasses import dataclass, field


def display_name(line: dict) -> str:
    """'masuk_unila' -> 'Masuk Unila'; the group's name for a line that belongs to one."""
    return line.get("group") or line["id"].replace("_", " ").title()


def side(p1: tuple[float, float], p2: tuple[float, float], pt: tuple[float, float]) -> int:
    """+1 right of p1->p2 (image coordinates, y down), -1 left, 0 on the line."""
    cross = (p2[0] - p1[0]) * (pt[1] - p1[1]) - (p2[1] - p1[1]) * (pt[0] - p1[0])
    return (cross > 0) - (cross < 0)


def crosses_segment(a, b, p1, p2) -> bool:
    """The step a->b passes through the segment p1-p2 (touching an end counts):
    a and b lie on different sides of the line, and p1 and p2 on different sides of the step."""
    return side(p1, p2, a) != side(p1, p2, b) and side(a, b, p1) != side(a, b, p2)


@dataclass
class _LineState:
    side: int = 0                                 # settled side, 0 = not known yet
    last: tuple[float, float] | None = None       # last point on the settled side
    pending: int = 0                              # frames in a row on the other side
    step: tuple = ()                              # (from point, to point, time) of the move
    counted: bool = False


@dataclass
class _Vehicle:
    last_seen: float
    labels: Counter = field(default_factory=Counter)
    conf_sum: float = 0.0
    lines: dict[str, _LineState] = field(default_factory=dict)


class LineCounter:
    """State of one camera. ``update`` returns the crossings completed in this frame."""

    def __init__(self, hysteresis_seconds: float = 0.35, forget_seconds: float = 3.0):
        self.hysteresis_seconds = hysteresis_seconds
        self.forget_seconds = forget_seconds
        self.interval = 0.2  # seconds between frames, measured; first guess 5 fps
        self.last_t: float | None = None
        self.hysteresis = 2
        self.vehicles: dict[int, _Vehicle] = {}
        # {line_id: {"in": {category: n}, "out": {category: n}}} today, for the live view;
        # the worker loads it from the database at the start of ``day``
        self.totals: dict[str, dict[str, dict[str, int]]] = {}
        self.day = None
        self.lock = threading.Lock()

    def update(self, t: float, boxes: list[dict], lines: list[dict]) -> list[dict]:
        if self.last_t is not None and t > self.last_t:
            self.interval = 0.8 * self.interval + 0.2 * (t - self.last_t)
        self.last_t = t
        self.hysteresis = max(1, round(self.hysteresis_seconds / self.interval))
        crossings = []
        for b in boxes:
            track_id = b.get("track_id")
            if track_id is None:
                continue
            v = self.vehicles.setdefault(track_id, _Vehicle(t))
            v.last_seen = t
            v.labels[b["category"]] += 1
            v.conf_sum += b["conf"]
            x1, _, x2, y2 = b["box"]
            pt = ((x1 + x2) / 2, y2)
            for line in lines:
                direction = self._step(v.lines.setdefault(line["id"], _LineState()), line, pt, t)
                if direction is None:
                    continue
                n = sum(v.labels.values())
                crossings.append({
                    "line_id": line["id"], "track_id": track_id, "direction": direction,
                    "category": v.labels.most_common(1)[0][0], "confidence": round(v.conf_sum / n, 3),
                    "crossed_at": v.lines[line["id"]].step[2],
                })
                per_category = self.totals.setdefault(line["id"], {"in": {}, "out": {}})[direction]
                category = crossings[-1]["category"]
                per_category[category] = per_category.get(category, 0) + 1
        self.vehicles = {k: v for k, v in self.vehicles.items() if t - v.last_seen <= self.forget_seconds}
        return crossings

    def _step(self, s: _LineState, line: dict, pt, t: float) -> str | None:
        p1, p2 = tuple(line["p1"]), tuple(line["p2"])
        now = side(p1, p2, pt)
        if now == 0:
            return None
        if s.side == 0 or now == s.side:
            s.side, s.last, s.pending = now, pt, 0
            return None
        if s.pending == 0:
            s.step = (s.last, pt, t)
        s.pending += 1
        if s.pending < self.hysteresis:
            return None
        through = crosses_segment(s.step[0], s.step[1], p1, p2)
        s.side, s.last, s.pending = now, pt, 0
        if not through or s.counted:
            return None
        s.counted = True
        in_side = -1 if line["in_direction"] == "left" else 1
        return "in" if now == in_side else "out"


_counters: dict[int, LineCounter] = {}
_counters_lock = threading.Lock()


def counter_for(config, camera_id: int) -> LineCounter:
    with _counters_lock:
        counter = _counters.get(camera_id)
        if counter is None:
            counter = _counters[camera_id] = LineCounter(
                config["LINE_HYSTERESIS_SECONDS"], config["TRACK_BUFFER_SECONDS"] + 1.0)
        return counter


def reset() -> None:
    """Test hook."""
    with _counters_lock:
        _counters.clear()
