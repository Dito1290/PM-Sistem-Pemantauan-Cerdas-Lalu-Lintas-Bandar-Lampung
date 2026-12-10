"""Tonton live Tugu Adipura di browser (HLS + YOLO), tanpa Playwright.

Menarik stream lewat komponen asli project (open_capture -> ffmpeg/HLS karena
.env SERIBU_CAPTURE_MODE=hls), menjalankan YOLO project pada tiap frame,
menggambar kotak + hitungan, lalu menyiarkannya sebagai MJPEG.

    python scripts\\tonton_tugu.py
Lalu buka di browser:  http://localhost:8008
Berhenti: Ctrl+C di terminal.
"""
from __future__ import annotations

import argparse
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BACKEND)
sys.path.insert(0, BACKEND)

_latest_jpeg: bytes | None = None
_lock = threading.Lock()
_stop = threading.Event()

# warna BGR per kategori
_COLORS = {
    "car": (80, 220, 80), "motorcycle": (0, 215, 255), "bus": (0, 140, 255),
    "truck": (0, 90, 255), "person": (60, 60, 230), "bicycle": (230, 200, 60),
}


def capture_loop(cctv: int, camera_id: int, fps: float, detect_interval: float) -> None:
    global _latest_jpeg
    from dataclasses import replace

    import cv2

    from citysight import create_app
    from citysight.pipeline.detector import get_detector
    from citysight.api.public import _draw_label
    from citysight.pipeline.tracking import make_tracker
    from citysight.pipeline.stream_reader import ReaderSettings, open_capture

    app = create_app()
    cfg = app.config
    print(f"mode Seribu Wajah: {cfg['SERIBU_CAPTURE_MODE']} "
          f"({'ffmpeg/HLS' if cfg['SERIBU_CAPTURE_MODE'] == 'hls' else 'Playwright'})")
    # Tarik stream pada fps tampilan yang mulus; YOLO jalan lebih jarang (lihat di bawah).
    settings = replace(ReaderSettings.from_config(cfg), frame_interval=1.0 / fps)
    detector = get_detector(cfg)
    tracker = make_tracker(cfg)
    url = f"https://seribuwajah.bandarlampungkota.go.id/list?cctv={cctv}"

    while not _stop.is_set():
        cap = open_capture(url, settings)
        if cap is None or not cap.isOpened():
            print("  stream belum terbuka, coba lagi 3s...")
            time.sleep(3)
            continue
        print(f"  stream terbuka (mengikuti irama real-time ffmpeg). "
              f"Buka http://localhost:8008 di browser.")
        # Satu loop, mengikuti irama ffmpeg (-re = kecepatan asli stream), jadi
        # grab() memberi frame dengan jarak tetap -> mulus seperti video player.
        next_detect = 0.0
        counts, boxes = None, []
        fps_t0, fps_n = time.monotonic(), 0
        while not _stop.is_set():
            if not cap.grab():
                break
            ok, frame = cap.retrieve()
            if not ok or frame is None:
                break
            h, w = frame.shape[:2]
            now = time.monotonic()
            fps_n += 1
            if now - fps_t0 >= 2.0:
                print(f"  ditampilkan: {fps_n / (now - fps_t0):.1f} fps", flush=True)
                fps_t0, fps_n = now, 0
            if now >= next_detect:
                next_detect = now + detect_interval
                try:
                    counts, boxes = detector.detect_with_boxes(frame)
                    boxes = tracker.update(time.time(), boxes) or boxes
                except Exception:  # noqa: BLE001 - jangan sampai mematikan tampilan
                    counts, boxes = None, []
            for b in boxes:
                x1, y1, x2, y2 = b["box"]
                p1 = (int(x1 * w), int(y1 * h))
                p2 = (int(x2 * w), int(y2 * h))
                color = _COLORS.get(b["category"], (200, 200, 200))
                cv2.rectangle(frame, p1, p2, color, 2)
                if "track_id" in b:
                    _draw_label(frame, str(b["track_id"]), p1[0], p1[1], color)
            if counts is not None:
                label = (f"mobil {counts.car}  motor {counts.motorcycle}  "
                         f"bus {counts.bus}  truk {counts.truck}  TOTAL {counts.total}")
                cv2.rectangle(frame, (0, 0), (w, 34), (0, 0, 0), -1)
                cv2.putText(frame, label, (10, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
            ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
            if ok:
                with _lock:
                    globals()["_latest_jpeg"] = buf.tobytes()
        cap.release()


_PAGE = b"""<!doctype html><html><head><meta charset=utf-8><title>Tugu Adipura - Live</title>
<style>html,body{margin:0;background:#111;height:100%}img{width:100%;height:100%;object-fit:contain}</style>
</head><body><img id=v>
<script>
const img=document.getElementById('v');let prev=null;
async function tick(){
  try{
    const r=await fetch('/frame.jpg?t='+Date.now(),{cache:'no-store'});
    if(r.ok){
      const url=URL.createObjectURL(await r.blob());
      const tmp=new Image();
      tmp.onload=()=>{img.src=url; if(prev)URL.revokeObjectURL(prev); prev=url;};
      tmp.src=url;
    }
  }catch(e){}
  setTimeout(tick,45);  // ~22x/detik; double-buffer jadi tidak kedip/hitam
}
tick();
</script></body></html>"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # senyapkan log akses
        pass

    def _safe_write(self, data: bytes) -> None:
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass  # browser menutup koneksi: wajar, abaikan

    def do_GET(self):
        if self.path == "/":
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(_PAGE)))
            self.end_headers()
            self._safe_write(_PAGE)
            return
        if self.path.startswith("/frame.jpg"):
            with _lock:
                jpg = _latest_jpeg
            if not jpg:
                self.send_error(503, "belum ada frame")
                return
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(jpg)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self._safe_write(jpg)
            return
        self.send_error(404)


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--cctv", type=int, default=31)
    p.add_argument("--camera-id", type=int, default=3)
    p.add_argument("--port", type=int, default=8008)
    p.add_argument("--fps", type=float, default=10.0, help="fps tampilan (stream mulus, real-time)")
    p.add_argument("--deteksi-interval", type=float, default=0.0, help="jarak antar deteksi YOLO (detik); 0 = tiap frame")
    args = p.parse_args()

    worker = threading.Thread(
        target=capture_loop,
        args=(args.cctv, args.camera_id, args.fps, args.deteksi_interval),
        daemon=True,
    )
    worker.start()

    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"Penampil live di  http://localhost:{args.port}   (Ctrl+C untuk berhenti)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nberhenti...")
    finally:
        _stop.set()
        server.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
