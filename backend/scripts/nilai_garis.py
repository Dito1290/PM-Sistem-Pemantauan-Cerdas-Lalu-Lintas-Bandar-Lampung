"""Nilai hitungan garis sistem terhadap hitungan manual pada video validasi (tahap 4).

Video dari ``rekam_validasi.py`` dijalankan lewat bagian yang sama dengan worker
(detektor YOLO, pelacak jarak, penghitung garis) pada fps yang dipilih, lalu setiap
lintasan sistem dicocokkan dengan tanda manual dari ``hitung_manual.py`` pada garis dan
arah yang sama, dengan selisih waktu paling lama ``--toleransi`` detik.

    python scripts/nilai_garis.py C:/data/validasi/cam1_20261216_205500.mp4
    python scripts/nilai_garis.py <video> --model models/yolo26s.pt --imgsz 512 --fps 5,3

Model, imgsz, confidence, dan pengaturan pelacak bawaannya dari .env (sama dengan
worker). Deteksi disimpan di <video>.<model>_<imgsz>.det.json, jadi menilai ulang dengan
fps, toleransi, atau garis lain tidak menjalankan YOLO lagi.

Hanya garis yang punya file <video>.<garis>.manual.csv yang dinilai.

Mode koreksi: ``--saran`` menulis lintasan sistem ke <video>.<garis>.saran.csv untuk
semua garis, lalu ``hitung_manual.py --koreksi`` menampilkannya sebagai tanda yang
diterima atau ditolak manusia. Buat saran dari model yang paling banyak menemukan
kendaraan pada 5 fps. Untuk motor malam, YOLO26m @ 960 ternyata kalah dari YOLO26s hasil
fine-tune (DECISIONS bagian 18). Saran hanya mempercepat kerja: kendaraan yang tidak
disarankan tetap harus ditandai sendiri, jika tidak, kendaraan yang terlewat model juga
terlewat dari acuan.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from collections import Counter

import cv2

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from citysight import create_app  # noqa: E402
from citysight.pipeline.detector import VehicleDetector, load_model  # noqa: E402
from citysight.pipeline.line_counter import LineCounter  # noqa: E402
from citysight.pipeline.tracking import make_tracker  # noqa: E402

NAMES = {"motorcycle": "motor", "car": "mobil", "bus": "bus", "truck": "truk"}


def detect_video(video: str, cfg, model_path: str, imgsz: int, every: float) -> list[tuple[float, list]]:
    """Boxes for one frame every ``every`` seconds, cached next to the video."""
    tag = f"{os.path.splitext(os.path.basename(model_path.rstrip('/')))[0]}_{imgsz}"
    cache = f"{os.path.splitext(video)[0]}.{tag}.det.json"
    if os.path.exists(cache):
        data = json.load(open(cache, encoding="utf-8"))
        if data["every"] <= every + 1e-9:
            return [(t, b) for t, b in data["frames"]]
    detector = VehicleDetector(
        load_model(model_path), cfg["YOLO_CLASS_NAMES"], confidence=cfg["YOLO_CONFIDENCE"],
        iou=cfg["YOLO_IOU"], imgsz=imgsz, device=cfg["YOLO_DEVICE"], agnostic_nms=cfg["YOLO_AGNOSTIC_NMS"],
        max_box_area=cfg.get("YOLO_MAX_BOX_AREA", 0.0),
    )
    cap = cv2.VideoCapture(video)
    fps = cap.get(cv2.CAP_PROP_FPS) or 10.0
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    frames, next_t, i = [], 0.0, 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        t = i / fps
        if t + 1e-6 >= next_t:
            frames.append((round(t, 3), detector.detect_with_boxes(frame)[1]))
            next_t += every
            if len(frames) % 100 == 0:
                print(f"  deteksi {tag}: {i}/{total} frame", flush=True)
        i += 1
    json.dump({"every": every, "frames": frames}, open(cache, "w", encoding="utf-8"))
    return frames


def system_crossings(frames, lines, cfg, fps: float) -> list[dict]:
    """Crossings as the worker would count them, each with ``x``, ``y``: the vehicle's
    bottom centre (0..1) in the frame where it crossed, for the marks of the correction mode."""
    tracker = make_tracker(cfg)
    counter = LineCounter(cfg["LINE_HYSTERESIS_SECONDS"], cfg["TRACK_BUFFER_SECONDS"] + 1.0)
    out, next_t = [], 0.0
    seen: dict[tuple[int, float], list] = {}
    for t, boxes in frames:
        if t + 1e-6 < next_t:
            continue
        next_t += 1.0 / fps
        tracked = tracker.update(t, [dict(b) for b in boxes])
        if tracked:
            for b in tracked:
                if b.get("track_id") is not None:
                    seen[(b["track_id"], t)] = b["box"]
            for c in counter.update(t, tracked, lines):
                x1, _, x2, y2 = seen.get((c["track_id"], c["crossed_at"]), (0.5, 0, 0.5, 0.5))
                out.append({**c, "x": round((x1 + x2) / 2, 4), "y": round(y2, 4)})
    return out


def save_suggestions(base: str, lines, crossings: list[dict], source: str) -> None:
    """One <video>.<garis>.saran.csv per line: the system's crossings for the correction
    mode of hitung_manual.py. These are suggestions, never the reference itself."""
    for line in lines:
        path = f"{base}.{line['id']}.saran.csv"
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["detik", "arah", "jenis", "x", "y", "sumber"])
            rows = sorted((c for c in crossings if c["line_id"] == line["id"]), key=lambda c: c["crossed_at"])
            for c in rows:
                w.writerow([f"{c['crossed_at']:.2f}", c["direction"], c["category"], c["x"], c["y"], source])
        print(f"  {len(rows):4d} saran -> {path}")


def match(manual: list[tuple[float, str]], system: list[tuple[float, str]], tol: float):
    """Closest pairs first, each mark used once. Returns [(manual_i, system_j)]."""
    pairs = sorted((abs(m[0] - s[0]), i, j) for i, m in enumerate(manual) for j, s in enumerate(system)
                   if abs(m[0] - s[0]) <= tol)
    used_m, used_s, out = set(), set(), []
    for _, i, j in pairs:
        if i not in used_m and j not in used_s:
            used_m.add(i)
            used_s.add(j)
            out.append((i, j))
    return out


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("video")
    p.add_argument("--model", help="bawaan YOLO_MODEL_PATH dari .env")
    p.add_argument("--imgsz", type=int, help="bawaan YOLO_IMGSZ dari .env")
    p.add_argument("--fps", default="5,3", help="fps yang diuji, dipisah koma")
    p.add_argument("--toleransi", type=float, default=1.5, help="selisih waktu maksimum (detik)")
    p.add_argument("--saran", action="store_true",
                   help="tulis <video>.<garis>.saran.csv untuk semua garis (fps pertama di --fps) "
                        "sebagai tanda mode koreksi hitung_manual.py, lalu selesai")
    a = p.parse_args()

    cfg = create_app().config
    model, imgsz = a.model or cfg["YOLO_MODEL_PATH"], a.imgsz or cfg["YOLO_IMGSZ"]
    fps_list = [float(x) for x in a.fps.split(",")]
    base = os.path.splitext(a.video)[0]
    lines = json.load(open(base + ".garis.json", encoding="utf-8"))
    if a.saran:
        frames = detect_video(a.video, cfg, model, imgsz, 1.0 / fps_list[0])
        source = f"{os.path.basename(model.rstrip('/'))}@{imgsz} {fps_list[0]:g}fps"
        print(f"Saran dari {source}:")
        save_suggestions(base, lines, system_crossings(frames, lines, cfg, fps_list[0]), source)
        return
    manual = {}
    for line in lines:
        path = f"{base}.{line['id']}.manual.csv"
        if os.path.exists(path):
            with open(path, newline="", encoding="utf-8") as f:
                manual[line["id"]] = [(float(r["detik"]), r["arah"], r["jenis"]) for r in csv.DictReader(f)]
    if not manual:
        sys.exit("Belum ada hitungan manual (<video>.<garis>.manual.csv). Jalankan hitung_manual.py dulu.")

    frames = detect_video(a.video, cfg, model, imgsz, 1.0 / max(fps_list))
    print(f"\n{os.path.basename(a.video)}  model {model} @ {imgsz}, toleransi {a.toleransi} dtk")
    for fps in fps_list:
        crossings = system_crossings(frames, [ln for ln in lines if ln["id"] in manual], cfg, fps)
        print(f"\n== {fps:g} fps ==")
        print(f"{'garis':14s} {'arah':4s} {'manual':>6s} {'sistem':>6s} {'selisih':>8s} {'cocok':>6s} "
              f"{'terlewat':>8s} {'berlebih':>8s} {'jenis benar':>11s}")
        for line_id, marks in manual.items():
            for direction in ("in", "out"):
                m = [(s, c) for s, d, c in marks if d == direction]
                s = [(x["crossed_at"], x["category"]) for x in crossings
                     if x["line_id"] == line_id and x["direction"] == direction]
                if not m and not s:
                    continue
                pairs = match(m, s, a.toleransi)
                same = sum(m[i][1] == s[j][1] for i, j in pairs)
                diff = f"{100 * (len(s) - len(m)) / len(m):+.0f}%" if m else "-"
                recall = f"{len(pairs)} ({100 * len(pairs) / len(m):.0f}%)" if m else "0"
                print(f"{line_id:14s} {direction.upper():4s} {len(m):6d} {len(s):6d} {diff:>8s} {recall:>6s} "
                      f"{len(m) - len(pairs):8d} {len(s) - len(pairs):8d} "
                      f"{same:>5d}/{len(pairs):<5d}")
                mc, sc = Counter(c for _, c in m), Counter(c for _, c in s)
                print("    per jenis (manual/sistem): " + ", ".join(
                    f"{NAMES[c]} {mc[c]}/{sc[c]}" for c in NAMES if mc[c] or sc[c]))


if __name__ == "__main__":
    main()
