"""Uji ambil stream Seribu Wajah lewat HLS/FFmpeg (tanpa Playwright).

Membuktikan jalur SERIBU_CAPTURE_MODE=hls sebelum dipakai di ingest: mengambil
stream_token dari API, membuka .m3u8 dengan FFmpeg (backend OpenCV), membaca
beberapa frame, dan menyimpan satu gambar. Memakai kode pipeline yang sama
(open_capture), jadi bila ini berhasil, ingest juga berhasil.

Jalankan dari folder backend (venv backend aktif):
    python scripts\\coba_hls_seribu.py --cctv 31 --api-key <KEY> --simpan bukti.jpg

--cctv 31 = Tugu Adipura 1. --api-key boleh diambil dari env SERIBU_API_KEY.
Tidak mengubah .env dan tidak menyentuh database.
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
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cctv", type=int, default=31, help="id kamera Seribu Wajah (31 = Tugu Adipura 1)")
    p.add_argument("--api-key", default=os.getenv("SERIBU_API_KEY", ""), help="kunci API daftar kamera")
    p.add_argument("--frame", type=int, default=10, help="berapa frame dicoba dibaca")
    p.add_argument("--simpan", default="bukti_hls.jpg", help="nama file gambar hasil")
    args = p.parse_args()

    if not args.api_key:
        print("Butuh --api-key atau env SERIBU_API_KEY.", file=sys.stderr)
        return 2

    # Pasang config HLS lewat env sebelum app dibuat, lalu pakai config asli.
    os.environ["SERIBU_CAPTURE_MODE"] = "hls"
    os.environ["SERIBU_API_KEY"] = args.api_key

    import cv2

    from citysight import create_app
    from citysight.pipeline.stream_reader import ReaderSettings, open_capture

    app = create_app()
    settings = ReaderSettings.from_config(app.config)
    url = f"https://seribuwajah.bandarlampungkota.go.id/list?cctv={args.cctv}"

    print(f"Membuka kamera {args.cctv} lewat HLS (FFmpeg)...")
    t0 = time.time()
    cap = open_capture(url, settings)
    if cap is None or not cap.isOpened():
        print(f"GAGAL membuka stream dalam {time.time() - t0:.1f}s. "
              f"Token mungkin tidak membuka .m3u8, atau API key salah.", file=sys.stderr)
        return 1
    print(f"  stream terbuka dalam {time.time() - t0:.1f}s")

    ok_count = 0
    last = None
    for _ in range(args.frame):
        if cap.grab():
            ok, frame = cap.retrieve()
            if ok and frame is not None:
                ok_count += 1
                last = frame
    cap.release()

    if last is None:
        print(f"Stream terbuka tapi 0/{args.frame} frame terbaca.", file=sys.stderr)
        return 1
    cv2.imwrite(args.simpan, last)
    h, w = last.shape[:2]
    print(f"  {ok_count}/{args.frame} frame terbaca, ukuran {w}x{h}")
    print(f"  gambar disimpan: {os.path.abspath(args.simpan)}")
    print("BERHASIL. Jalur HLS siap dipakai (set SERIBU_CAPTURE_MODE=hls di .env).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
