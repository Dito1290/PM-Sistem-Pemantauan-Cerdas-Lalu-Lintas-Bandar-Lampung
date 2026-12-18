"""Rekam video asli kamera Seribu Wajah untuk validasi hitungan garis (tahap 4).

Bawaannya video disimpan 1280x720 pada 10 fps (H.264, sekitar 15 MB per 5 menit),
ukuran yang sama dengan yang dipakai pipeline, cukup jelas untuk hitungan manual,
dan bisa dijalankan ulang lewat pipeline dengan model atau fps berbeda (5 fps, 3 fps).
``--asli`` menyalin aliran 1080p 25 fps apa adanya (sekitar 200 MB per 5 menit). Garis hitung kamera saat itu disimpan di sebelahnya
(``<nama>.garis.json``), karena kamera PTZ bisa berubah sudut setelahnya.

Jalankan dari folder backend (butuh SERIBU_API_KEY di .env dan ffmpeg di PATH):

    python scripts/rekam_validasi.py --keluaran C:/data/validasi --detik 300
    python scripts/rekam_validasi.py --keluaran C:/data/validasi --kamera 3 --detik 300

Nama file: cam<id>_<YYYYMMDD>_<HHMMSS>.mp4 (waktu WIB saat mulai rekam).
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import threading
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from citysight import create_app  # noqa: E402
from citysight.pipeline.browser_capture import seribu_wajah_camera  # noqa: E402
from citysight.pipeline.seribu_hls import (  # noqa: E402
    _ffmpeg_binary, _fetch_token, _header_block, stream_url,
)
from citysight.pipeline.stopped_vehicle import Zones  # noqa: E402

WIB = timezone(timedelta(hours=7))


def rekam(camera_id: int, cctv_id: int, cfg, folder: str, detik: float, asli: bool, hasil: dict) -> None:
    token = _fetch_token(cfg["SERIBU_API_URL"], cfg["SERIBU_API_KEY"], cfg["SERIBU_REFERER"])
    if not token:
        hasil[camera_id] = "GAGAL: tidak dapat stream_token"
        return
    nama = f"cam{camera_id}_{datetime.now(WIB):%Y%m%d_%H%M%S}"
    video = os.path.join(folder, nama + ".mp4")
    with open(os.path.join(folder, nama + ".garis.json"), "w", encoding="utf-8") as f:
        json.dump(Zones(cfg["ANOMALY_ZONES_FILE"]).lines(camera_id), f, indent=2)
    cmd = [
        _ffmpeg_binary(), "-hide_banner", "-loglevel", "error", "-nostdin",
        "-headers", _header_block(token, cfg["SERIBU_REFERER"]),
        "-i", stream_url(cctv_id, cfg["SERIBU_STREAM_BASE"]),
        "-t", str(detik), "-an",
    ]
    if asli:
        cmd += ["-c", "copy"]
    else:
        cmd += ["-vf", "fps=10,scale=1280:720", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26"]
    cmd += ["-movflags", "+faststart", "-y", video]
    proses = subprocess.run(cmd, capture_output=True, text=True, timeout=detik + 120)
    if proses.returncode != 0 or not os.path.exists(video):
        hasil[camera_id] = f"GAGAL: {proses.stderr.strip()[:200]}"
        return
    hasil[camera_id] = f"{video} ({os.path.getsize(video) / 1e6:.1f} MB)"


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--keluaran", required=True, help="folder video (di luar repo; video tidak masuk git)")
    p.add_argument("--kamera", default="", help="id kamera dipisah koma (bawaan: semua kamera aktif)")
    p.add_argument("--detik", type=float, default=300.0, help="panjang rekaman per kamera")
    p.add_argument("--asli", action="store_true", help="simpan aliran asli 1080p 25 fps (besar)")
    a = p.parse_args()

    app = create_app()
    cfg = app.config
    if not cfg["SERIBU_API_KEY"] or not _ffmpeg_binary():
        sys.exit("Butuh SERIBU_API_KEY di .env dan ffmpeg di PATH.")
    with app.app_context():
        from citysight.models import Camera
        kamera = {c.id: seribu_wajah_camera(c.stream_url) for c in Camera.query.filter_by(status="active", deleted_at=None)}
    pilih = {int(x) for x in a.kamera.split(",") if x.strip()} or set(kamera)
    kamera = {k: v for k, v in kamera.items() if k in pilih and v is not None}
    if not kamera:
        sys.exit("Tidak ada kamera Seribu Wajah yang cocok.")

    os.makedirs(a.keluaran, exist_ok=True)
    print(f"Merekam {a.detik:.0f} dtk dari kamera {sorted(kamera)} ke {a.keluaran} ...", flush=True)
    hasil: dict[int, str] = {}
    utas = [threading.Thread(target=rekam, args=(cid, cctv, cfg, a.keluaran, a.detik, a.asli, hasil))
            for cid, cctv in kamera.items()]
    for u in utas:
        u.start()
    for u in utas:
        u.join()
    for cid in sorted(hasil):
        print(f"kamera {cid}: {hasil[cid]}")


if __name__ == "__main__":
    main()
