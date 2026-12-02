# Runbook: Deploy metode penangkapan HLS/FFmpeg ke produksi (CitySight)

Migrasi kamera Seribu Wajah dari Playwright (Chrome headless) ke pembacaan HLS
langsung dengan **ffmpeg sistem**. Sejak commit migrasi, `SERIBU_CAPTURE_MODE`
default = `hls`; mode `browser` (Playwright) tetap ada sebagai fallback/rollback.

Target produksi:
- **Laptop (edge AI)**: ingest + worker YOLO (GPU).
- **VPS**: deploy langsung (tanpa Docker) — API/dashboard/DB, dan/atau ingest bila
  dijalankan di sana.

> Peralihan ini transparan di tampilan: landing page & dashboard hanya membaca frame
> dari backend (`/api/public/cameras/{id}/frame.jpg`, `/api/public/cameras/{id}/stream.mjpg`,
> SSE `/api/stream/detections`). Tidak ada kode frontend yang terikat metode capture.

---

## 1. Prasyarat: ffmpeg sistem yang mendukung HTTPS

Mode `hls` memakai **ffmpeg sistem** (di PATH, atau env `FFMPEG_BINARY`). ffmpeg yang
dibundel `opencv-python` TIDAK punya TLS, jadi tidak dipakai. Paket ffmpeg dari distro
Linux dan build Gyan (Windows) sudah mendukung `https`.

**Laptop (Windows): sudah terpenuhi** — ffmpeg Gyan 9.0.1, `https` tersedia.
Jika perlu pasang ulang: `winget install Gyan.FFmpeg`.

**VPS (Linux): cek lalu pasang bila perlu.**

```bash
# a) cek (mungkin sudah ada)
ffmpeg -hide_banner -version | head -1 2>/dev/null && \
ffmpeg -hide_banner -protocols 2>/dev/null | tr -d ' ' | grep -ix https && echo "https OK" || echo "ffmpeg/https BELUM ADA"

# b) pasang bila belum ada / tanpa https
sudo apt update && sudo apt install -y ffmpeg          # Debian/Ubuntu
# sudo dnf install -y ffmpeg                            # Fedora/RHEL/Alma/Rocky (perlu RPM Fusion/EPEL)

# c) verifikasi ulang -> harus "https OK"
```

Tanpa ffmpeg ber-TLS, mode `hls` gagal-connect dan StreamReader masuk loop reconnect.

---

## 2. Variabel .env produksi

`.env` produksi **TIDAK di-commit** (berisi rahasia). Hanya didokumentasikan di
`backend/.env.example`. Yang terkait migrasi ini:

| Variabel | Nilai | Catatan |
|---|---|---|
| `SERIBU_CAPTURE_MODE` | `hls` | Sudah jadi default; set eksplisit agar jelas. |
| `SERIBU_API_KEY` | `<isi sendiri>` | **RAHASIA.** Kunci API daftar kamera → cookie `stream_token`. Jangan commit. Wajib saat mode `hls`. |
| `SERIBU_SESSION_MAX_SECONDS` | *(kosongkan)* | Default 9000 dtk (2,5 jam) sudah cukup. Isi hanya untuk soak test. |
| `FFMPEG_BINARY` / `FFPROBE_BINARY` | *(kosongkan)* | Hanya bila ffmpeg tidak di PATH. |

Variabel produksi lain (`SECRET_KEY`, `JWT_SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`,
`YOLO_MODEL_PATH`, dll.) **tidak berubah**. Jika `SERIBU_API_KEY` kosong saat mode `hls`,
aplikasi **gagal-start** dengan pesan jelas (fail fast) — ini disengaja.

---

## 3. Langkah deploy (tugas berurutan)

> **MENUNGGU INFO**: cara layanan dijalankan di VPS (systemd / nohup / screen / tmux /
> pm2 / perintah manual). Begitu diberi tahu, bagian ini diisi perintah persis.

Kerangka umum (minim downtime):

1. **Tarik kode**: di host, `git fetch && git checkout feat/hls-capture` (atau merge ke
   `main` lalu pull), pada folder project.
2. **Pasang prasyarat**: pastikan ffmpeg ber-TLS ada (Bagian 1). Tidak ada dependensi
   Python baru untuk mode `hls`.
3. **Set .env**: `SERIBU_CAPTURE_MODE=hls`, `SERIBU_API_KEY=...` (Bagian 2).
4. **Restart layanan penangkap**: hanya **ingest** dan **worker** yang membaca capture;
   **beat** tak terpengaruh. (Perintah persis menyusul.)
5. **Verifikasi**: Bagian 5.

Laptop (edge) saat ini dijalankan manual lewat jendela cmd (worker/beat/ingest). Restart =
tutup jendela ingest+worker lama, buka lagi dengan `.env` mode `hls`.

---

## 4. Verifikasi produksi

Setelah restart, cek:

- **Dashboard**: ketiga kamera (Tugu Adipura=31, Depan SD 2 Rajabasa=313, Underpass
  Unila=310) tampil, frame mengalir, hitungan YOLO berjalan.
- **Proses**: ada 3 proses ffmpeg (satu per kamera). Linux: `pgrep -a ffmpeg | grep cctv_`.
- **Log ingest/worker**: muncul `Camera X: stream opened` untuk ketiga kamera, tanpa loop
  `stream tidak dapat dibuka`.
- **Tidak ada Chrome Seribu Wajah**: mode `hls` tidak memakai Playwright.

Skrip bantu (menarik 1 kamera 15 dtk, fakeredis, tanpa DB):
`.venv\Scripts\python scripts\jalankan_tugu.py --cctv 31 --detik 15`

---

## 5. Rencana rollback ke Playwright (WAJIB siap sebelum go-live)

Rollback instan tanpa deploy ulang kode:

1. Di `.env`: ubah `SERIBU_CAPTURE_MODE=hls` → `SERIBU_CAPTURE_MODE=browser`.
2. Restart **ingest** + **worker**. Beat tak perlu.
3. Verifikasi frame kembali mengalir (sekarang via Playwright).

**PENTING — syarat rollback di tiap host:** mode `browser` butuh Playwright + browser
(Chromium: `playwright install chromium`, atau Chrome via `BROWSER_CHANNEL=chrome`)
TERPASANG di host itu. Di **laptop** sudah ada. Di **VPS**, bila Playwright/Chromium
belum terpasang, rollback `browser` tidak akan jalan di sana — maka:
- simpan Playwright+Chromium tetap terpasang di host yang ingin bisa rollback, **atau**
- jadikan laptop sebagai target rollback penangkapan.

---

## 6. Catatan 24/7, sumber daya & biaya

**Lebih ringan (tanpa Chrome per kamera):**
- Playwright lama: 1 Chrome headless per kamera (3 Chrome → ratusan MB s/d >1 GB RAM),
  plus rantai canvas→JPEG→base64→decode.
- HLS: 1 proses ffmpeg per kamera (puluhan MB masing-masing) + Python yang sudah ada.
  Hemat RAM besar, CPU lebih rendah.
- Tetap ada: ffmpeg men-decode seluruh 25 fps tiap kamera (±1–2 core untuk 3 kamera);
  beban utama tetap **YOLO**. Penghematan nyata untuk rencana VPS CPU-only.

**Daur ulang token (hal utama yang dipantau saat pertama lewat ~3 jam):**
- Sesi ffmpeg didaur ulang tiap `SERIBU_SESSION_MAX_SECONDS` (default 2,5 jam), di bawah
  umur token server ~3 jam, supaya token selalu segar.
- Saat daur ulang, log menampilkan:
  `Seribu HLS camera X: recycling session for a fresh stream_token.`
  lalu `Camera X: stream opened` lagi (reconnect cepat).
- **Pantau saat pertama melewati ~2,5–3 jam:** pastikan tiap kamera reconnect mulus
  (tidak menetap `reconnecting`/offline lebih dari jeda reconnect), frame tetap mengalir,
  dan jumlah proses ffmpeg tetap 3.
- Soak test cepat tanpa menunggu berjam-jam: set `SERIBU_SESSION_MAX_SECONDS=60` lalu
  jalankan `scripts\tonton_tugu.py --cctv 31`, amati 2–3 siklus di log.

**Live view landing page (MJPEG):**
- Panel kamera utama memakai `/api/public/cameras/{id}/stream.mjpg` (satu koneksi
  terus-menerus, tanpa kedip). Tiap penonton yang membuka panel itu menahan **1 thread**
  server API selama koneksi hidup.
- Flask dev server (`threaded=True`) cukup untuk demo. Untuk VPS publik, jalankan API
  dengan cukup thread, mis. `gunicorn -k gthread --threads 32 -w 2 wsgi:app`, dan bila
  di belakang nginx pastikan `proxy_buffering off` (endpoint sudah kirim
  `X-Accel-Buffering: no`).

---

## 7. Deploy dengan Docker Compose (VPS, full stack CPU)

`docker-compose.yml` di root menjalankan semuanya di satu host:

| Service | Isi |
|---|---|
| `db` | PostgreSQL 17, data di volume `pgdata` |
| `redis` | Redis 7 (antrean frame, live frame, broker Celery) |
| `api` | `flask db upgrade` lalu gunicorn (gthread, 2 worker x 32 thread) |
| `worker` | Celery YOLO (`--pool=threads --concurrency 3`) |
| `beat` | Celery Beat (agregasi statistik, anomali) |
| `ingest` | penangkap kamera HLS (ffmpeg ada di dalam image) |
| `web` | nginx: build frontend + proxy `/api` ke `api` (buffering mati untuk SSE/MJPEG) |

Hanya `web` yang membuka port ke luar (`WEB_PORT`, default 80). `db`, `redis`, dan `api`
tidak terbuka ke internet. api/worker/beat/ingest memakai **satu image** backend
(`backend/Dockerfile`, torch versi CPU).

**Mode `browser` (Playwright) tidak tersedia di image ini** (Chromium tidak dipasang).
Rollback ke Playwright di VPS Docker berarti menambah `playwright install --with-deps chromium`
ke `backend/Dockerfile`, atau menjalankan penangkapan dari laptop.

### 7.1 Persiapan sekali di VPS

```bash
# Docker Engine + plugin compose (Ubuntu/Debian)
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # logout/login sekali

git clone <repo> citysight && cd citysight
git checkout feat/hls-capture    # atau main setelah merge

# .env untuk compose (di samping docker-compose.yml): password Postgres, URL-safe
echo "POSTGRES_PASSWORD=$(python3 -c 'import secrets; print(secrets.token_urlsafe(24))')" > .env
# WEB_PORT=8080   # tambahkan bila port 80 sudah dipakai nginx/aplikasi lain di host

# .env aplikasi
cp backend/.env.example backend/.env
nano backend/.env
```

Isi `backend/.env` minimal: `SECRET_KEY`, `JWT_SECRET_KEY`, `SERIBU_API_KEY`,
`FRONTEND_ORIGINS=http://<ip-atau-domain-vps>`, dan untuk CPU:

```
YOLO_MODEL_PATH=models/yolo26n.pt
YOLO_DEVICE=cpu
DETECTION_INTERVAL_SECONDS=0.5
```

`DATABASE_URL`, `REDIS_URL`, `CELERY_BROKER_URL`, `TRUSTED_PROXY_COUNT`,
`ANOMALY_ZONES_FILE`, dan `ANOMALY_PHOTO_DIR` di `backend/.env` **diabaikan**: compose
menimpanya agar mengarah ke container.

File di luar git, salin manual ke VPS (mis. `scp`):
- bobot YOLO ke `backend/models/` (mis. `yolo26n.pt`);
- zona jalan (opsional) ke `backend/data/zones.json`. Id kamera di DB baru bisa berbeda
  dari laptop; atur ulang zona bila perlu.

### 7.2 Jalankan

```bash
docker compose up -d --build
docker compose ps                 # semua "running"/"healthy"
docker compose logs -f api ingest worker
```

Build pertama lama (torch CPU, ±1-2 GB unduhan). Lalu buat admin dan kamera:

```bash
docker compose exec api flask --app wsgi users create --username admin --email admin@example.org --role admin
```

Tambahkan 3 kamera (id Seribu Wajah 31, 313, 310) lewat dashboard admin, dengan
`stream_url` `https://seribuwajah.bandarlampungkota.go.id/list?cctv=<id>`. Dalam ±10 detik
(`CAMERA_SYNC_INTERVAL_SECONDS`) ingest membuka stream-nya.

### 7.3 Verifikasi

```bash
curl -s http://localhost:${WEB_PORT:-80}/api/health      # semua "ok"
docker compose top ingest | grep -c ffmpeg                # 3, satu per kamera
docker compose logs ingest | grep "stream opened"         # 3 baris
```

Buka `http://<ip-vps>/`: peta kamera tampil, panel utama mengalir mulus (MJPEG).

### 7.4 Update, rollback, berhenti

```bash
git pull && docker compose up -d --build     # update kode
docker compose restart ingest worker         # setelah ubah backend/.env
docker compose down                          # berhenti; data DB tetap di volume pgdata
```

Rollback kode: `git checkout <commit-lama> && docker compose up -d --build`.
**Jangan** `docker compose down -v` kecuali memang ingin menghapus seluruh data database.
