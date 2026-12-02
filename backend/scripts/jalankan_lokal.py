"""Jalankan API, ingest, dan deteksi dalam satu proses, tanpa Docker, PostgreSQL, Redis, dan Celery.

Hanya untuk uji lokal di laptop. Alur resmi tetap PostgreSQL + Redis + worker
Celery (docs/DECISIONS.md). Di sini deteksi YOLO dijalankan langsung di thread
pembaca kamera, dan "Redis" berupa fakeredis di memori proses ini, jadi semuanya
harus satu proses.

Isi backend/.env (selain yang ada di .env.example):
    APP_ENV=development
    DATABASE_URL=sqlite:///dev.db      (file di backend/instance/dev.db)
    REDIS_URL=fakeredis://
    CELERY_BROKER_URL=memory://
    BROWSER_CHANNEL=chrome             (atau `playwright install chromium`)
    YOLO_DEVICE=0                      (GPU; kosongkan untuk CPU)
Paket tambahan: pip install -r requirements-dev.txt (fakeredis) dan
requirements-ml.txt, model di models/yolo.pt (DECISIONS.md bagian 1).

Contoh (dari folder backend, dengan venv backend):
    python scripts\\jalankan_lokal.py --isi-kamera
    flask --app wsgi users create --username admin --email admin@example.org --role admin

--isi-kamera menambahkan CAM-01..03 dari DECISIONS.md bagian 5 bila tabel kamera kosong.
Zona jalan tetap di zones.json (scripts/atur_zona.py).

Batasan: high_density dan camera_offline tidak jalan (butuh fungsi PostgreSQL dan
Celery Beat); stopped_vehicle dan people_on_road jalan. Deteksi lebih lambat dari
worker Celery terpisah karena pembaca kamera menunggu YOLO selesai.
"""
from __future__ import annotations

import argparse
import os
import sys
import threading

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BACKEND)
sys.path.insert(0, BACKEND)

from sqlalchemy import JSON, Integer, inspect  # noqa: E402

from citysight import create_app  # noqa: E402
from citysight.extensions import db  # noqa: E402
from citysight.ingest import IngestSupervisor  # noqa: E402
from citysight.models import Camera  # noqa: E402
from citysight.tasks.detection import detect_latest_frame  # noqa: E402

KAMERA = [
    ("CAM-01", "Jl. Z.A. Pagar Alam, Rajabasa", -5.3673, 105.2325, 313),
    ("CAM-02", "Jl. Z.A. Pagar Alam, Labuhan Ratu", -5.37176, 105.23925, 310),
    ("CAM-03", "Bundaran Gajah, Enggal", -5.42229, 105.2582, 31),
]


def siapkan_sqlite() -> None:
    """Buat tabel bila belum ada. Migrasi Alembic khusus PostgreSQL, jadi dipakai create_all."""
    if db.engine.dialect.name != "sqlite" or inspect(db.engine).has_table("cameras"):
        return
    tables = db.metadata.tables
    # date_trunc/AT TIME ZONE tidak ada di SQLite.
    for c in list(tables["hourly_stats"].constraints):
        if c.name == "ck_hourly_stats_hour_aligned":
            tables["hourly_stats"].constraints.discard(c)
    tables["anomalies"].c.details.type = JSON()
    # BIGINT tidak menjadi rowid otomatis di SQLite; INTEGER menjadi.
    tables["detections"].c.id.type = Integer()
    db.create_all()
    with db.engine.begin() as conn:
        conn.exec_driver_sql("PRAGMA journal_mode=WAL")
    print("Database SQLite dibuat:", db.engine.url.database)


def isi_kamera() -> None:
    if db.session.query(Camera).count():
        return
    for name, location, lat, lng, cctv in KAMERA:
        db.session.add(Camera(name=name, location=location, latitude=lat, longitude=lng, status="active",
                              stream_url=f"https://seribuwajah.bandarlampungkota.go.id/list?cctv={cctv}"))
    db.session.commit()
    print("Kamera CAM-01..03 ditambahkan.")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--isi-kamera", action="store_true", help="tambah CAM-01..03 bila belum ada kamera")
    p.add_argument("--port", type=int, default=5000)
    a = p.parse_args()

    app = create_app()
    with app.app_context():
        siapkan_sqlite()
        if a.isi_kamera:
            isi_kamera()

    # shortcut: tanpa worker Celery, deteksi dijalankan langsung di thread pembaca kamera;
    # pakai worker Celery + Redis asli untuk kecepatan penuh (DECISIONS.md bagian 9).
    supervisor = IngestSupervisor(app, scheduler=lambda camera_id: detect_latest_frame.apply(args=[camera_id]))
    threading.Thread(target=supervisor.run_forever, daemon=True).start()
    app.run(host="127.0.0.1", port=a.port, threaded=True)


if __name__ == "__main__":
    main()
