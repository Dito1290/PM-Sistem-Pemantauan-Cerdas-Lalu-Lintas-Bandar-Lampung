# Ringkasan Audit Project — Sistem Pemantauan Cerdas Lalu Lintas Bandar Lampung (CitySight)

Tanggal audit: 3 Desember 2026 (±12.40–12.50 WIB)
Dasar: isi repository ini (commit terakhir `83773f9`, 2 Des 2026), dokumen di `docs/`, dan pengecekan website live `http://54.206.137.22`.
Audit hanya membaca; tidak ada file project yang diubah (selain menambah file ini dan file PPT).

---

## 1. Fitur yang sudah SELESAI (ada kode + bukti)

| Fitur | Bukti |
|---|---|
| Backend REST API (Flask) — 21 endpoint: auth, kamera (CRUD), deteksi, statistik per jam/harian, ringkasan, anomali, publik, health | `backend/citysight/api/*`, `backend/citysight/auth/routes.py` |
| Autentikasi JWT, peran `admin` / `operator`, pembatas percobaan login, logout (token dicabut) | `auth/routes.py`, `auth/login_limiter.py`, `models/user.py` |
| Basis data PostgreSQL: 5 tabel (`users`, `cameras`, `detections`, `hourly_stats`, `anomalies`), 4 migrasi Alembic | `backend/migrations/versions/0001–0004` |
| Pengambilan gambar 3 kamera CCTV Seribu Wajah via HLS/FFmpeg (default), Playwright sebagai fallback | `pipeline/seribu_hls.py`, `pipeline/browser_capture.py`, `docs/DECISIONS.md` §15 |
| Deteksi kendaraan YOLO26m (mobil, motor, bus, truk; orang & sepeda sebagai label bantu) lewat worker Celery + Redis | `pipeline/detector.py`, `tasks/detection.py`, `docs/DECISIONS.md` §1, §6 |
| Penyimpanan 1 baris/kamera/menit + agregasi statistik per jam (Celery Beat) | `DECISIONS.md` §9, `tasks/stats.py` |
| Indikasi anomali `high_density` dan `camera_offline` + notifikasi Telegram (dengan foto) | `tasks/anomaly.py`, `services/notifier.py`, `DECISIONS.md` §8 |
| API konfirmasi operator (benar/salah) + rangkuman ketepatan + foto peringatan | `api/anomalies.py`, `docs/API_ANOMALI.md` |
| Realtime: SSE `/api/stream/detections`, live view MJPEG di landing | `api/stream.py`, `api/public.py` |
| Landing page publik + peta Leaflet 3 kamera dengan gambar deteksi terbaru | `frontend/src/features/landing/*` |
| Dasbor: login, ringkasan, halaman kamera (grafik 24 jam/7 hari, unduh CSV), ruang kendali, kelola kamera (admin), ambang peringatan kepadatan lokal | `frontend/src/features/dashboard/*`, `router.tsx` |
| PWA (manifest, ikon, service worker) | `frontend/public/manifest.webmanifest`, `sw.js` |
| Deploy full stack Docker Compose (db, redis, api, worker, beat, ingest, web) | `docker-compose.yml`, `docs/RUNBOOK_HLS.md` §7 |
| **Website online** | `http://54.206.137.22` → HTTP 200; `/api/health` → `{"database":"ok","redis":"ok"}`; `/api/public/cameras` → 3 kamera dengan deteksi terbaru 05:44 UTC (12.44 WIB) 3 Des 2026 |

Verifikasi tambahan saat audit:
- Build frontend (`npm run build`, salinan di folder sementara) **berhasil**.
- Suite test backend: **178 fungsi test** di 18 file. **Tidak bisa dijalankan** di laptop audit karena butuh PostgreSQL (`TEST_DATABASE_URL`); semua test berhenti di tahap koneksi DB. Hasil lulus/gagal belum terverifikasi dalam audit ini.

## 2. Fitur DALAM PENGEMBANGAN

| Fitur | Status |
|---|---|
| Anomali `stopped_vehicle` (kendaraan berhenti) & `people_on_road` (orang di badan jalan) | Kode ada, ditandai "percobaan" di `DECISIONS.md` §10–12; belum diuji pada kejadian nyata di Bandar Lampung |
| Tampilan anomali & tombol konfirmasi operator di dasbor | API backend siap, tetapi frontend belum memanggil `/api/anomalies` (dasbor hanya memakai ambang kepadatan di browser) |
| Optimasi server tanpa GPU (`DETECTION_INTERVAL_SECONDS`, dukungan OpenVINO, pilihan model n/s/m) | `DECISIONS.md` §14 "percobaan"; belum diuji di vCPU VPS / gambar siang |
| Runbook deploy produksi HLS | `RUNBOOK_HLS.md` §3 masih bertanda "MENUNGGU INFO" |
| Perubahan kecil belum di-commit | `backend/citysight/api/stream.py` (1 baris) |

## 3. Fitur BELUM DIKERJAKAN

- Fine-tuning model YOLO dengan gambar Seribu Wajah berlabel (masih bobot COCO).
- Uji akurasi formal AI-01 (angka di docs hanya perkiraan awal).
- Aplikasi mobile native (Android/iOS) — yang ada hanya PWA web.
- Fitur pelaporan kondisi jalan oleh pengguna/warga — tidak ditemukan di repository.
- Pelacakan GPS — sistem hanya memakai koordinat statis kamera (latitude/longitude di tabel `cameras`).
- Deteksi perubahan sudut kamera PTZ.
- Domain + HTTPS (website diakses lewat IP dan HTTP).
- Izin resmi akses stream dari Diskominfo.

## 4. Teknologi yang digunakan

- **Backend:** Python 3.12, Flask 3.1, SQLAlchemy 2, Flask-Migrate/Alembic, Flask-JWT-Extended, Pydantic, Gunicorn
- **Antrean & proses latar:** Redis 7, Celery 5.5 (worker + beat)
- **AI / visi komputer:** Ultralytics YOLO26m, OpenCV (headless), FFmpeg (HLS), Playwright (fallback), OpenVINO (opsional)
- **Database:** PostgreSQL 17
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, TanStack Query, React Router 7, Leaflet / react-leaflet, Motion
- **Notifikasi:** Telegram Bot API
- **Deploy:** Docker Compose, Nginx (container web), VPS

## 5. Kendala yang ditemukan (bersumber dari dokumentasi project)

1. **Akses CCTV:** permintaan langsung ke stream Seribu Wajah dijawab 401; sistem memakai halaman/pemutar publik. Izin resmi Diskominfo belum ada (`DECISIONS.md` §5).
2. **Beban & biaya komputasi:** Playwright 3 kamera membuat CPU 90–100% (alasan migrasi ke HLS). VPS GPU sekitar Rp6–9 juta/bulan; di CPU YOLO26m hanya ±2,2 gambar/detik, model lebih kecil lebih kurang akurat (YOLO26n cocok 56%, YOLO26s 74% terhadap acuan) (`DECISIONS.md` §14).
3. **Akurasi deteksi motor:** konfigurasi terpilih (YOLO26m, 960, conf 0,25) menangkap ±69% motor pada uji awal 36 motor acuan; angka ini perkiraan, bukan uji AI-01 (`DECISIONS.md` §6). Pengaturan untuk malam hari belum diputuskan (§13).
4. **Peringatan palsu:** penjemput sekolah, pejalan kaki beriringan, motor parkir tepi jalan; kamera PTZ yang berputar/zoom membuat zona tidak pas (`DECISIONS.md` §10–12).
5. **Penyimpangan dari proposal:** model YOLO26m/conf 0,25 berbeda dari proposal (varian n, conf 0,70) dan perlu persetujuan dosen (`DECISIONS.md` §6).
6. **Pengujian:** test backend butuh PostgreSQL; belum dijalankan ulang dalam audit ini.

## 6. Dasar informasi yang digunakan dalam PPT

| Slide | Sumber |
|---|---|
| 1 Cover | `README.md`, author commit git (Arko Fernanda Wibawa, Dito Gilang Permadi, Adira Nur Wahid, Orcacansleep), gambar live `/api/public/cameras/1/frame.jpg` (3 Des 2026 12.42 WIB) |
| 2 Capaian | Hitungan dari kode: 21 endpoint (dekorator route), 5 model tabel, 4 jenis anomali, 178 fungsi test; screenshot landing live `http://54.206.137.22` |
| 3 Progres | Pemeriksaan kode per komponen (bagian 1–3 dokumen ini); arsitektur dari `docker-compose.yml` dan `RUNBOOK_HLS.md`. Tidak memakai persentase karena tidak ada backlog/tracker sebagai dasar ukur |
| 4 Kendala | `docs/DECISIONS.md` §5, 6, 10–14; `RUNBOOK_HLS.md`; hasil audit frontend & test |
| 5 Rencana | Disusun dari item "belum dikerjakan" dan "langkah berikutnya" yang tertulis di docs. Screenshot dasbor diambil dari mode demo lokal (`npm run dev:demo`) karena dasbor live butuh akun; angka di screenshot itu simulasi dan sudah diberi keterangan |
