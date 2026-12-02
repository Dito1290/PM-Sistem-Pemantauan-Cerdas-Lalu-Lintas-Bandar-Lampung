# Migrasi Penangkapan Kamera: Playwright → FFmpeg/HLS (CitySight)

Panduan ini berisi **prompt siap-tempel** untuk sesi Claude Opus 5.5 dan **rencana kerja
lengkap** untuk menuntaskan migrasi metode penangkapan kamera Seribu Wajah dari
Playwright (headless Chrome, berat) ke pembacaan HLS langsung dengan ffmpeg (ringan).

Repo: `C:\Users\arkof\PM-Sistem-Pemantauan-Cerdas-Lalu-Lintas-Bandar-Lampung`
Kode backend: `backend/`

---

## 0. Konteks singkat (untuk kamu, pemilik proyek)

- **Proyek**: CitySight — pemantauan lalu lintas cerdas untuk CCTV **publik** Kota
  Bandar Lampung (portal `seribuwajah.bandarlampungkota.go.id`, videonya ditampilkan
  ke pengunjung umum). Sistem menangkap frame lalu menjalankan YOLO untuk menghitung
  kendaraan dan mendeteksi anomali.
- **Masalah lama**: kamera Seribu Wajah ditangkap lewat Playwright — satu Chrome
  headless per kamera, lalu frame disalin via canvas → JPEG → base64. Berat di CPU/RAM
  (lihat `docs/DECISIONS.md` bagian 14: 3 kamera membuat CPU 90–100%).
- **Metode baru (sudah dibuat & terbukti untuk 1 kamera)**: baca stream HLS langsung
  dengan **ffmpeg sistem**, memakai endpoint stream yang sama yang dipakai pemutar web
  publik situs itu. Tanpa Chrome. Jauh lebih ringan.
- **Ini kode proyek sendiri dan datanya publik.** Fokus tugas adalah rekayasa
  perangkat lunak (refactor, test, dokumentasi), bukan menembus apa pun. Tetap hormati
  Ketentuan Layanan dan rate limit situs. Untuk produksi jangka panjang, sebaiknya minta
  akses stream/kunci resmi ke Diskominfo Bandar Lampung.

### 3 kamera produksi
| Nama | Seribu Wajah id | stream_url (sudah di DB) |
|---|---|---|
| Tugu Adipura 1 | `31` | `https://seribuwajah.bandarlampungkota.go.id/list?cctv=31` |
| Depan SD 2 Rajabasa | `313` | `.../list?cctv=313` |
| Underpass Unila | `310` | `.../list?cctv=310` |

Ketiganya sudah terdaftar di database. **Peralihan ke HLS bersifat global** lewat satu
opsi `SERIBU_CAPTURE_MODE=hls` — tidak ada kode khusus per-kamera.

---

## 1. PROMPT SIAP-TEMPEL (untuk sesi Claude Opus 5.5)

> Salin seluruh blok di bawah ini sebagai pesan pertama ke sesi Opus 5.5 yang dibuka
> di dalam folder repo.

```
Di CitySight, penangkapan video kamera "Seribu Wajah" sudah dipindah dari Playwright
(satu headless Chrome per kamera, berat) ke pembacaan stream langsung dengan ffmpeg
(ringan, tanpa Chrome). Modulnya sudah dibuat di sesi sebelumnya dan ada di repo
(belum di-commit). Tugasmu: finalisasi dan rapikan — bukan merancang ulang.

LANGKAH PERTAMA: baca MIGRASI_HLS.md di root repo (konteks, daftar berkas yang berubah,
rencana kerja, verifikasi, catatan produksi). WAJIB baca Bagian 6: ada DUA set perubahan
belum-di-commit yang tercampur — hanya kerjakan (A) modul streaming ffmpeg, JANGAN sentuh
(B) fitur DETECTION_INTERVAL_SECONDS / live preview.

Modul utama: backend/citysight/pipeline/seribu_hls.py — baca kode + komentarnya untuk
memahami cara kerjanya (urusan koneksi stream sudah ditangani di sana, tidak perlu kamu
ubah). Pemilihan metode bersifat global lewat SERIBU_CAPTURE_MODE=hls, berlaku untuk
3 kamera (id 31, 313, 310). Jalur Playwright lama tetap ada sebagai fallback
(mode "browser") — jaga tetap utuh.

Lingkungan: mode ffmpeg memakai ffmpeg sistem di PATH (bukan yang dibundel opencv-python);
sudah terpasang di laptop ini.

Kerjakan daftar TUGAS di MIGRASI_HLS.md satu per satu:
1) tinjau kode & laporkan temuan dulu;
2) unit test backend/tests/test_seribu_hls.py — tanpa panggilan jaringan (mock requests
   & subprocess): uji penyusunan argumen ffmpeg, frame hasil retrieve() yang writable,
   batas umur sesi, dan pembentukan URL;
3) dokumentasi: kebutuhan ffmpeg sistem + ringkasan singkat di docs/DECISIONS.md;
4) hapus skrip diagnosa sekali-pakai (scripts/diagnosa_*.py, cek_ffmpeg_seribu.py) &
   berkas bukti (bukti_*.jpg, tugu_live.jpg); simpan coba_hls_seribu.py, jalankan_tugu.py,
   tonton_tugu.py;
5) verifikasi 3 kamera (id 31, 313, 310) — beri aku perintahnya, aku yang jalankan;
6) kesiapan 24/7 (dokumentasikan SERIBU_SESSION_MAX_SECONDS + cara soak test cepat);
7) commit di branch baru, tunggu persetujuanku.

Aturan: tunjukkan diff tiap langkah; jangan commit sampai kusetujui; jangan commit .env.
Kalau suatu perintah perlu akses jaringan dan lingkunganmu memblokirnya, beri aku
perintahnya — aku yang jalankan lalu tempel hasilnya. Mulai dari tugas 1.
```

---

## 2. Rencana kerja lengkap (acuan detail di luar prompt)

### Keadaan saat ini (sudah selesai di sesi sebelumnya, BELUM di-commit)
- `backend/citysight/pipeline/seribu_hls.py` — **baru**. Capture HLS via ffmpeg subprocess:
  ambil `stream_token`, kirim ke ffmpeg sebagai header, `-re`, frame writable, daur ulang
  sesi 2,5 jam, token cache 2 menit (dedupe multi-kamera).
- `backend/citysight/pipeline/stream_reader.py` — `open_capture` bercabang ke HLS saat
  `SERIBU_CAPTURE_MODE=hls`; selain itu tetap Playwright. `ReaderSettings` menerima field
  `seribu_*`.
- `backend/citysight/config.py` — opsi `SERIBU_CAPTURE_MODE`, `SERIBU_API_URL`,
  `SERIBU_API_KEY`, `SERIBU_STREAM_BASE`, `SERIBU_REFERER` + validasi.
- `backend/.env.example` — opsi terdokumentasi.
- `backend/.env` — **sudah diaktifkan**: `SERIBU_CAPTURE_MODE=hls`, `SERIBU_API_KEY=...`.
- Skrip: `coba_hls_seribu.py` (tes cepat), `jalankan_tugu.py` (runner 1 kamera + YOLO),
  `tonton_tugu.py` (penampil live di browser). Plus skrip diagnosa sekali-pakai.

### Yang masih harus dikerjakan (ringkasan tugas di prompt)
1. Tinjau + pastikan fallback Playwright utuh.
2. Unit test `test_seribu_hls.py` (tanpa jaringan).
3. Dokumentasi: kebutuhan ffmpeg sistem, setup, DECISIONS.md.
4. Bersih-bersih skrip & berkas bukti.
5. Verifikasi 3 kamera (31, 313, 310).
6. Kesiapan 24/7 & catatan VPS/biaya.
7. Commit di branch baru, tunggu persetujuan.

### Prasyarat lingkungan
- **ffmpeg sistem** di PATH, mendukung https. Windows: `winget install Gyan.FFmpeg`
  (sudah terpasang di laptop ini, v9.0.1). Di VPS Linux: `apt install ffmpeg`.
  ffmpeg bawaan opencv-python TIDAK dipakai (tanpa TLS).
- Node.js tidak lagi diperlukan untuk kamera Seribu Wajah pada mode HLS (hanya untuk
  mode Playwright lama).

---

## 3. Verifikasi manual 3 kamera (jalankan sendiri)

Dari folder `backend` (venv aktif), uji tiap kamera membuka stream via HLS:

```powershell
cd C:\Users\arkof\PM-Sistem-Pemantauan-Cerdas-Lalu-Lintas-Bandar-Lampung\backend
.venv\Scripts\python.exe scripts\jalankan_tugu.py --cctv 31  --detik 15
.venv\Scripts\python.exe scripts\jalankan_tugu.py --cctv 313 --camera-id 1 --detik 15
.venv\Scripts\python.exe scripts\jalankan_tugu.py --cctv 310 --camera-id 2 --detik 15
```
Tiap perintah harus menampilkan `stream opened`, `frame terbaru 1280x720`, dan hitungan
YOLO. (API key diambil dari `.env` otomatis bila sudah di-set.)

Tonton live satu kamera di browser:
```powershell
.venv\Scripts\python.exe scripts\tonton_tugu.py --cctv 31
# buka http://localhost:8008
```

---

## 4. Soak test 24/7 (bukti daur ulang token tanpa menunggu 3 jam)

Percepat daur ulang ke 60 detik untuk melihat siklus re-autentikasi berulang:
```powershell
$env:SERIBU_SESSION_MAX_SECONDS=60
.venv\Scripts\python.exe scripts\tonton_tugu.py --cctv 31
```
Di log akan muncul tiap ~60 detik:
```
Seribu HLS camera 31: recycling session for a fresh stream_token.
  stream terbuka (mengikuti irama real-time ffmpeg)...
```
Tutup terminal setelah puas agar `SERIBU_SESSION_MAX_SECONDS` kembali ke default (2,5 jam).

---

## 5. Catatan produksi & biaya

- **Lebih ringan**: menghapus 3 Chrome headless (Playwright) menghemat RAM besar dan CPU.
  Alur base64 lama hilang.
- **VPS**: biaya terbesar tetap GPU untuk YOLO. Penghematan nyata muncul bila target
  pindah ke **VPS CPU-only** dengan model YOLO kecil (YOLO26n/s) — capture ringan ini
  membebaskan CPU untuk YOLO. Ukur dulu dengan 3 kamera sebelum memutuskan ukuran VPS
  (bandingkan dengan angka Playwright di `docs/DECISIONS.md` bagian 14).
- **Wajib**: ffmpeg terpasang di VPS; mode `hls` akan gagal-connect bila ffmpeg tak ada.
- **24/7**: daur ulang sesi 2,5 jam + loop reconnect + flag `-reconnect` ffmpeg menjaga
  aliran tetap hidup dan token selalu segar. Pantau sekali saat pertama melewati ~3 jam
  untuk memastikan di lingkungan produksi.

---

## 6. Berkas yang berubah di sesi ini (BELUM di-commit) — titik awal untuk Opus

> PENTING: repo ini punya DUA set perubahan belum-di-commit yang tercampur:
> **(A) migrasi HLS** (pekerjaan yang harus difinalisasi) dan **(B) fitur
> `DETECTION_INTERVAL_SECONDS` / live preview** yang SUDAH ADA sebelum migrasi.
> Jangan campur keduanya. Hanya kerjakan (A).

### (A) Berkas BARU — bagian migrasi HLS
| Berkas | Peran | Tindakan |
|---|---|---|
| `backend/citysight/pipeline/seribu_hls.py` | Inti: capture HLS via ffmpeg | SIMPAN (inti) |
| `backend/scripts/coba_hls_seribu.py` | Tes cepat 1 kamera | SIMPAN |
| `backend/scripts/jalankan_tugu.py` | Runner 1 kamera + YOLO | SIMPAN |
| `backend/scripts/tonton_tugu.py` | Penampil live di browser | SIMPAN |
| `backend/scripts/diagnosa_hls_seribu.py` | Diagnosa sekali-pakai | HAPUS |
| `backend/scripts/diagnosa_ffmpeg_seribu.py` | Diagnosa sekali-pakai | HAPUS |
| `backend/scripts/diagnosa_rantai_seribu.py` | Diagnosa sekali-pakai | HAPUS |
| `backend/scripts/cek_ffmpeg_seribu.py` | Diagnosa sekali-pakai | HAPUS |
| `backend/bukti_hls.jpg`, `backend/bukti_ffmpeg.jpg`, `backend/tugu_live.jpg` | Output uji | HAPUS |
| `MIGRASI_HLS.md` | Panduan ini | SIMPAN |

### (A) Berkas DIUBAH — bagian migrasi HLS
| Berkas | Perubahan migrasi HLS | Catatan |
|---|---|---|
| `backend/citysight/config.py` | Blok opsi `SERIBU_*` + validasinya | File ini JUGA memuat perubahan `DETECTION_INTERVAL_SECONDS` milik set (B) — jangan diutak-atik |
| `backend/citysight/pipeline/stream_reader.py` | Field `seribu_*` di `ReaderSettings` + cabang HLS di `open_capture` | Field `live_preview` di sini milik set (B) |
| `backend/.env.example` | Blok opsi `SERIBU_*` | Baris `DETECTION_INTERVAL_SECONDS` milik set (B) |
| `backend/.env` | Sudah di-set `SERIBU_CAPTURE_MODE=hls` + `SERIBU_API_KEY` | **Gitignored** — tidak muncul di `git status`, tapi memang sudah diubah |

### (B) JANGAN DISENTUH — perubahan yang sudah ada sebelum migrasi
Ini fitur `DETECTION_INTERVAL_SECONDS` / live preview yang belum selesai/di-commit,
**bukan** bagian migrasi HLS. Biarkan apa adanya:
- `backend/citysight/ingest.py`
- `backend/citysight/pipeline/browser_capture.py`
- `backend/citysight/pipeline/live_frame.py`
- `backend/citysight/tasks/detection.py`
- `backend/tests/test_ingest.py`, `test_pipeline.py`, `test_stream_reader.py`
- `docs/DECISIONS.md`
- (dan bagian `DETECTION_INTERVAL_SECONDS` di dalam `config.py`, `.env.example`, `stream_reader.py`)

### Saran commit
Karena set (A) dan (B) tercampur di beberapa berkas, buat **commit terpisah** untuk
migrasi HLS. Minimal: `seribu_hls.py` + skrip yang disimpan + bagian `SERIBU_*` dari
`config.py`/`stream_reader.py`/`.env.example` (pakai `git add -p` untuk memilih hunk
`SERIBU_*` saja, sisakan hunk `DETECTION_INTERVAL_SECONDS`). Jangan commit `.env`
(berisi kunci; sudah gitignored) dan berkas yang ditandai HAPUS.

---

## 8. PROMPT SIAP-TEMPEL — terapkan ke PRODUKSI (fase setelah commit)

> Pakai ini SETELAH branch `feat/hls-capture` (set A) ter-commit. Tujuannya menjadikan
> ffmpeg/HLS metode default untuk ketiga kamera di produksi, menggantikan Playwright,
> lalu deploy & verifikasi. Salin seluruh blok sebagai pesan pertama ke sesi Opus yang
> dibuka di dalam folder repo.

```
Lanjutan migrasi CitySight. Branch feat/hls-capture sudah berisi modul penangkapan
kamera "Seribu Wajah" via ffmpeg (set A), teruji & ter-commit. Sekarang terapkan ke
PRODUKSI sebagai metode default untuk ketiga kamera (id 31, 313, 310), menggantikan
Playwright. Baca MIGRASI_HLS.md dulu untuk konteks. Ini tugas rilis/deploy, bukan
merancang ulang.

Peralihan ini TRANSPARAN di tampilan: landing page/dashboard hanya menampilkan frame
dari backend, jadi tidak perlu ditulis ulang — yang berubah cuma sumber frame-nya
(dari Playwright ke ffmpeg). Tetap cek apakah ada kode frontend yang nyangkut ke metode
lama; kalau ada, tangani minimal.

TUGAS:

1) Jadikan ffmpeg/HLS sebagai metode DEFAULT:
   - ubah default SERIBU_CAPTURE_MODE jadi "hls" (config.py + .env.example);
   - JAGA jalur "browser" (Playwright) tetap ada sebagai fallback/rollback — jangan hapus;
   - cek landing page/frontend/dashboard untuk kode spesifik metode penangkapan; laporkan.

2) Prasyarat runtime produksi — ffmpeg yang mendukung https harus ada di tempat backend
   berjalan (yang dibundel opencv-python tidak mendukung https):
   - baca cara deploy proyek dulu (docker-compose.yml / Dockerfile / systemd — cek sendiri);
   - kalau backend jalan di Docker: tambahkan ffmpeg ke image worker/ingest (Dockerfile),
     bukan cuma ke host;
   - kalau jalan langsung di VPS: beri aku perintah pasang ffmpeg untuk OS server itu +
     satu perintah cek apakah "https" muncul di daftar protokol. Aku yang jalankan.

3) Konfigurasi produksi (tanpa menaruh rahasia ke git):
   - daftar variabel .env produksi yang perlu di-set: SERIBU_CAPTURE_MODE=hls,
     SERIBU_API_KEY=..., SERIBU_SESSION_MAX_SECONDS (default cukup);
   - .env produksi JANGAN di-commit; cukup dokumentasikan di .env.example / runbook.

4) Runbook deploy (kamu susun, AKU yang jalankan di server):
   langkah urut tarik branch -> build/instal -> restart layanan ingest/worker -> verifikasi,
   dengan perintah persis sesuai cara deploy proyek. Usahakan minim downtime.

5) Verifikasi di produksi (aku jalankan, aku tempel hasilnya):
   ketiga kamera tampil di dashboard, frame mengalir, hitungan YOLO jalan, dan log
   menunjukkan sesi diperbarui tanpa stream putus saat melewati batas umur sesi.

6) Rencana rollback (wajib ada sebelum go-live):
   cara instan balik ke Playwright (SERIBU_CAPTURE_MODE=browser lalu restart) — tulis
   langkah persisnya.

7) Catatan 24/7 & biaya: ringkas di runbook dampak sumber daya (tanpa Chrome per kamera)
   dan apa yang perlu dipantau pertama kali melewati ~3 jam.

ATURAN: tunjukkan diff tiap langkah; jangan commit .env/rahasia; JANGAN jalankan perintah
apa pun di server produksi sendiri — beri aku perintahnya, aku yang jalankan lalu tempel
hasilnya; jangan hapus jalur Playwright (itu rollback-ku). Mulai dari tugas 1.
```
