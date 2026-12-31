#!/usr/bin/env bash
# Jalankan CitySight di laptop dengan SATU perintah, mode ringan TANPA Docker:
#   ./jalankan.sh
# Database SQLite (backend/instance/dev.db), Redis tiruan di memori (fakeredis), deteksi YOLO
# langsung di proses API (scripts/jalankan_lokal.py). Berhenti: Ctrl+C. Log: folder logs/.
# Batasan mode ini: anomali high_density & camera_offline tidak jalan (butuh PostgreSQL + Celery Beat).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
LOG="$ROOT/logs"; mkdir -p "$LOG"

# Port API: 5000, atau 5001 bila 5000 dipakai AirPlay macOS
API_PORT=5000
lsof -iTCP:5000 -sTCP:LISTEN >/dev/null 2>&1 && API_PORT=5001
export API_PORT

# Variabel ini menimpa backend/.env hanya untuk proses ini (file .env tidak diubah)
export APP_ENV=development
export DATABASE_URL="sqlite:///dev.db" REDIS_URL="fakeredis://" CELERY_BROKER_URL="memory://"
export SERIBU_CAPTURE_MODE=browser BROWSER_CHANNEL=chrome YOLO_DEVICE=cpu

trap 'echo; echo "Menghentikan semua service..."; kill $(jobs -p) 2>/dev/null; wait 2>/dev/null' EXIT INT TERM

cd "$ROOT/backend"
source .venv/bin/activate

# Backend: API + ambil CCTV + YOLO dalam satu proses; isi 3 kamera bila DB masih kosong
python scripts/jalankan_lokal.py --isi-kamera --port "$API_PORT" >"$LOG/backend.log" 2>&1 &
until curl -s "http://127.0.0.1:$API_PORT/api/health" >/dev/null 2>&1; do sleep 1; done
echo "✓ Backend jalan di port $API_PORT (3 kamera CCTV terbuka dalam ±1 menit)"

# Akun login dasbor (sekali saja, hanya di database lokal)
if flask --app wsgi users create --username admin --email admin@example.org --role admin \
     --password admin123 >/dev/null 2>&1; then
  echo "✓ Akun dasbor dibuat: admin / admin123"
fi

# Frontend
cd "$ROOT/frontend"
[ -d node_modules/@tanstack/react-query ] || npm ci
./node_modules/.bin/vite </dev/null >"$LOG/frontend.log" 2>&1 &
echo "✓ Buka http://localhost:5173   (login dasbor: admin / admin123, berhenti: Ctrl+C)"
wait
