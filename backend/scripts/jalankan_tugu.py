"""Jalankan SATU kamera (Tugu Adipura, cctv 31) dari stream HLS, lalu berhenti.

Memakai komponen ingest asli: StreamReader + jalur capture dari .env
(SERIBU_CAPTURE_MODE=hls -> ffmpeg, bukan Playwright). Merekam frame ke
fakeredis, lalu menjalankan YOLO project pada frame terbaru untuk menghitung
kendaraan. Time-boxed supaya selesai sendiri. Tidak menyentuh database/Postgres.

    python scripts\\jalankan_tugu.py --detik 20
"""
from __future__ import annotations

import argparse
import os
import sys
import time

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BACKEND)
sys.path.insert(0, BACKEND)


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--cctv", type=int, default=31)
    p.add_argument("--camera-id", type=int, default=3)
    p.add_argument("--detik", type=int, default=20, help="berapa detik menarik stream")
    p.add_argument("--simpan", default="tugu_live.jpg")
    args = p.parse_args()

    import fakeredis

    from citysight import create_app
    from citysight.pipeline import frame_queue
    from citysight.pipeline.stream_reader import ReaderSettings, StreamReader

    app = create_app()
    cfg = app.config
    print(f"mode Seribu Wajah : {cfg['SERIBU_CAPTURE_MODE']}  "
          f"({'ffmpeg/HLS' if cfg['SERIBU_CAPTURE_MODE'] == 'hls' else 'Playwright'})")

    r = fakeredis.FakeStrictRedis()
    settings = ReaderSettings.from_config(cfg)
    url = f"https://seribuwajah.bandarlampungkota.go.id/list?cctv={args.cctv}"

    print(f"Menarik Tugu Adipura (cctv {args.cctv}) selama {args.detik}s...")
    t0 = time.time()
    reader = StreamReader(args.camera_id, url, r, settings)
    reader.start()

    # tunggu frame pertama / sampai batas waktu
    deadline = t0 + args.detik
    first_at = None
    while time.time() < deadline:
        n = frame_queue.queue_length(r, args.camera_id)
        if first_at is None and n:
            first_at = time.time()
            print(f"  frame pertama masuk setelah {first_at - t0:.1f}s")
        time.sleep(0.5)
    reader.stop()
    reader.join(timeout=5)

    # ambil frame terbaru dari buffer
    latest = frame_queue.take_latest(r, args.camera_id)
    jpeg = getattr(latest, "jpeg", None) if latest else None
    if not jpeg:
        print("  BELUM ada frame tersimpan. Cek koneksi / ffmpeg.", file=sys.stderr)
        return 1

    import cv2
    import numpy as np

    frame = cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR)
    print(f"  frame terbaru: {frame.shape[1]}x{frame.shape[0]}")

    # YOLO project pada frame terbaru
    try:
        from citysight.pipeline.detector import get_detector

        counts, boxes = get_detector(cfg).detect_with_boxes(frame)
        print(f"  YOLO -> mobil={counts.car} motor={counts.motorcycle} "
              f"bus={counts.bus} truk={counts.truck}  TOTAL={counts.total}  "
              f"(kotak: {len(boxes)})")
    except Exception as exc:  # noqa: BLE001
        print(f"  YOLO dilewati: {exc}")

    cv2.imwrite(args.simpan, frame)
    print(f"  gambar disimpan: {os.path.abspath(args.simpan)}")
    print("SELESAI.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
