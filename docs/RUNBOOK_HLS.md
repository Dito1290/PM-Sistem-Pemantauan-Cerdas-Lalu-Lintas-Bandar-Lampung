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

## 7. Opsi Docker Compose (permintaan rekan — deliverable terpisah)

Rekan menyewa VPS dan ingin `docker-compose`. Ini belum dibuat di repo. Bila diperlukan,
disusun terpisah: `Dockerfile` (image dengan **ffmpeg** terpasang untuk worker/ingest),
`docker-compose.yml` (api, worker, beat, ingest, + Postgres & Redis bila ingin satu
paket). Catatan kunci: ffmpeg wajib ada **di dalam image**, bukan hanya di host.
