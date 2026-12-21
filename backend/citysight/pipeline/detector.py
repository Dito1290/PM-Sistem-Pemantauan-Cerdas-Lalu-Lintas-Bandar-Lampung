"""YOLO vehicle detector.

* The model is loaded once per worker process (or thread) and reused for every frame.
* Weights are never downloaded: the file at YOLO_MODEL_PATH must exist,
  otherwise ``ModelUnavailable`` is raised (Ultralytics would otherwise try to
  fetch well-known names such as ``yolo11n.pt`` from the internet).
* Class ids are resolved from ``model.names`` at load time instead of assuming
  COCO ids, and loading fails if any of car/motorcycle/bus/truck is missing.
* Counts are "vehicles visible in this frame". There is no tracking, so they
  must not be read as the number of unique vehicles passing the camera.
"""
from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)

CATEGORIES = ("car", "motorcycle", "bus", "truck")


class ModelUnavailable(RuntimeError):
    """Weights missing or the ML runtime is not installed."""


class ModelConfigError(RuntimeError):
    """The model's labels do not match the configured vehicle classes."""


@dataclass(frozen=True)
class VehicleCounts:
    car: int = 0
    motorcycle: int = 0
    bus: int = 0
    truck: int = 0

    @property
    def total(self) -> int:
        return self.car + self.motorcycle + self.bus + self.truck


def resolve_class_ids(model_names: dict[int, str] | list[str], wanted: dict[str, str]) -> dict[int, str]:
    """Map model class ids to our categories using label names."""
    if isinstance(model_names, (list, tuple)):
        model_names = dict(enumerate(model_names))
    by_label = {str(label).strip().lower(): int(class_id) for class_id, label in model_names.items()}
    mapping: dict[int, str] = {}
    missing = []
    for category in CATEGORIES:
        label = str(wanted[category]).strip().lower()
        if label not in by_label:
            missing.append(f"{category}->'{wanted[category]}'")
            continue
        mapping[by_label[label]] = category
    if missing:
        available = ", ".join(sorted(by_label))
        raise ModelConfigError(
            f"Model labels missing for {', '.join(missing)}. Available labels: {available}. "
            "Adjust YOLO_CLASS_NAMES."
        )
    return mapping


PERSON = "person"
BICYCLE = "bicycle"
# Helper labels: detected and returned as boxes, never counted as vehicles.
# Bicycles let cyclists be recognised as riders (people_on_road), 2026-11-24.
HELPERS = (PERSON, BICYCLE)


def _iou(a: list[float], b: list[float]) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def agnostic_nms(items: list[dict], iou: float) -> list[dict]:
    """Keep the most confident of every group of boxes overlapping more than ``iou``,
    whatever their class (what Ultralytics' agnostic_nms does). IoU does not change
    when x and y are scaled, so relative coordinates give the same result as pixels."""
    kept: list[dict] = []
    for item in sorted(items, key=lambda d: d["conf"], reverse=True):
        if all(_iou(item["box"], k["box"]) <= iou for k in kept):
            kept.append(item)
    return kept


class VehicleDetector:
    def __init__(self, model: Any, class_names: dict[str, str], *, confidence: float, iou: float,
                 imgsz: int = 640, device: str | None = None, agnostic_nms: bool = True,
                 person_label: str | None = None, max_box_area: float = 0.0):
        self.model = model
        self.max_box_area = max_box_area  # share of the frame; 0 = no limit
        # Read once: for exported models (OpenVINO) every .names access builds a new backend.
        names = model.names
        self.class_map = resolve_class_ids(names, class_names)
        self.confidence = confidence
        self.iou = iou
        self.imgsz = imgsz
        self.device = device
        self.agnostic_nms = agnostic_nms
        self.person_id = self._person_id(names, person_label)
        # With people on, bicycles are detected too so that cyclists count as riders.
        bicycle_id = self._person_id(names, BICYCLE) if self.person_id is not None else None
        self.helper_ids = {i: c for i, c in ((self.person_id, PERSON), (bicycle_id, BICYCLE)) if i is not None}
        log.info("Detector ready; class map %s, helper labels %s, conf=%.2f iou=%.2f",
                 self.class_map, self.helper_ids, confidence, iou)

    @staticmethod
    def _person_id(model_names, label: str | None) -> int | None:
        if not label:
            return None
        names = dict(enumerate(model_names)) if isinstance(model_names, (list, tuple)) else model_names
        for class_id, name in names.items():
            if str(name).strip().lower() == label.strip().lower():
                return int(class_id)
        log.warning("Model has no '%s' label; people on the road are not detected.", label)
        return None

    def detect(self, frame) -> VehicleCounts:
        return self.detect_with_boxes(frame)[0]

    def detect_with_boxes(self, frame) -> tuple[VehicleCounts, list[dict]]:
        """Vehicle counts plus boxes {"category", "conf", "box": [x1, y1, x2, y2]} relative to
        the frame (0..1). Boxes include people (category "person") when a person label is
        set; people are never counted as vehicles.

        With people included, class-agnostic NMS must not run in predict(): a rider's box
        overlaps the motorcycle's and would remove it. predict() then runs per-class NMS and
        the class-agnostic step is applied here to the vehicle boxes only.
        """
        with_people = self.person_id is not None
        classes = sorted(self.class_map) + sorted(self.helper_ids)
        kwargs = dict(
            conf=self.confidence,
            iou=self.iou,
            imgsz=self.imgsz,
            classes=classes,
            agnostic_nms=self.agnostic_nms and not with_people,
            verbose=False,
        )
        if self.device:
            kwargs["device"] = self.device
        result = self.model.predict(frame, **kwargs)[0]
        vehicles: list[dict] = []
        unplaced: list[str] = []  # vehicles without coordinates (only from test doubles)
        people: list[dict] = []
        boxes = result.boxes
        if boxes is not None and len(boxes):
            class_ids = boxes.cls.tolist()
            scores = boxes.conf.tolist()
            xyxyn = boxes.xyxyn.tolist() if getattr(boxes, "xyxyn", None) is not None else [None] * len(class_ids)
            for class_id, score, xy in zip(class_ids, scores, xyxyn):
                # predict() already applies conf; re-check in case a backend ignores it.
                if score < self.confidence:
                    continue
                category = self.class_map.get(int(class_id)) or self.helper_ids.get(int(class_id))
                if category is None:
                    continue
                if xy is None:
                    if category not in HELPERS:
                        unplaced.append(category)
                    continue
                if self.max_box_area and category not in HELPERS \
                        and (xy[2] - xy[0]) * (xy[3] - xy[1]) > self.max_box_area:
                    continue  # implausibly large for a vehicle on a CCTV view
                item = {"category": category, "conf": round(float(score), 3),
                        "box": [round(float(v), 4) for v in xy]}
                (people if category in HELPERS else vehicles).append(item)
        if with_people and self.agnostic_nms:
            vehicles = agnostic_nms(vehicles, self.iou)
        counts = dict.fromkeys(CATEGORIES, 0)
        for category in [v["category"] for v in vehicles] + unplaced:
            counts[category] += 1
        return VehicleCounts(**counts), vehicles + people


_override: VehicleDetector | None = None
_local = threading.local()
_load_lock = threading.Lock()


def load_model(path: str) -> Any:
    """``path`` is a weights file (.pt) or an exported model folder such as
    ``models/yolo26n_openvino_model`` (faster on Intel CPUs)."""
    weights = Path(path)
    if not weights.exists():
        raise ModelUnavailable(
            f"YOLO weights not found at '{weights}'. Place the chosen model file there "
            "(see docs/DECISIONS.md); automatic download is disabled."
        )
    try:
        from ultralytics import YOLO
    except ImportError as exc:
        raise ModelUnavailable(
            "Ultralytics is not installed. Install backend/requirements-ml.txt on inference workers."
        ) from exc
    return YOLO(str(weights.resolve()))


def get_detector(config) -> VehicleDetector:
    """One model per worker process, or per thread with ``--pool threads``.

    Ultralytics models are not thread-safe, so a model is never shared
    between threads; each thread loads its own copy once and reuses it.
    """
    if _override is not None:
        return _override
    detector = getattr(_local, "detector", None)
    if detector is None:
        # One thread at a time: three threads compiling OpenVINO models at once hung the
        # worker on EC2 (all threads idle, queue growing). The warm-up inference is inside
        # the lock because the backend is built on the first predict().
        with _load_lock:
            model = load_model(config["YOLO_MODEL_PATH"])
            detector = VehicleDetector(
                model,
                config["YOLO_CLASS_NAMES"],
                confidence=config["YOLO_CONFIDENCE"],
                iou=config["YOLO_IOU"],
                imgsz=config["YOLO_IMGSZ"],
                device=config["YOLO_DEVICE"],
                agnostic_nms=config["YOLO_AGNOSTIC_NMS"],
                person_label=config.get("YOLO_PERSON_CLASS") or None,
                max_box_area=config.get("YOLO_MAX_BOX_AREA", 0.0),
            )
            import numpy as np

            detector.detect_with_boxes(np.zeros((64, 64, 3), np.uint8))
        _local.detector = detector
    return detector


def set_detector(detector: VehicleDetector | None) -> None:
    """Test hook: force every thread to use ``detector`` (None = normal loading)."""
    global _override
    _override = detector
