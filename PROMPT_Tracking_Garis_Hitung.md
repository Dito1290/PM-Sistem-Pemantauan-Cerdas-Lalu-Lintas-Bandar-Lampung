# Prompt: Tracking ID Kendaraan, Garis Hitung In/Out, Validasi 100 Gambar, Fine-tuning Malam

> Salin seluruh isi di bawah garis ini ke Claude Code (atau AI coding lain) yang dibuka di folder
> `PM-Sistem-Pemantauan-Cerdas-Lalu-Lintas-Bandar-Lampung`.

---

## Konteks

Kamu bekerja di project CitySight (Sistem Pemantauan Cerdas Lalu Lintas Bandar Lampung).
Sebelum menulis kode, BACA dulu:

- `docs/DECISIONS.md` (terutama §6, §7, §9, §10, §12, §13, §14, §15)
- `backend/citysight/tasks/detection.py` (alur deteksi + simpan 1 baris/menit)
- `backend/citysight/pipeline/detector.py` (YOLO, `detect_with_boxes`, kotak relatif 0..1)
- `backend/citysight/pipeline/frame_queue.py` (`take_latest` membuang frame lama)
- `backend/citysight/pipeline/stopped_vehicle.py` (format `zones.json`, `in_zone`, pencocokan kotak tanpa tracker)
- `backend/citysight/models/detection.py`, `models/hourly_stat.py`, `services/stats_service.py`
- `backend/scripts/atur_zona.py`, `backend/tests/`

### Kondisi sekarang (yang dikritik dosen pembimbing)

- Ingest mengambil ±5 frame/detik per kamera (HLS/FFmpeg), worker menjalankan YOLO26m (imgsz 960, conf 0,25) di setiap frame.
- Ke PostgreSQL hanya disimpan **frame pertama tiap menit** per kamera (`DETECTION_SAVE_INTERVAL_SECONDS=60`, kunci Redis `camera:saved:<id>:<menit>`). Isinya hitungan "kendaraan yang terlihat di satu gambar" (`car_count`, `motorcycle_count`, `bus_count`, `truck_count`, `total_vehicle`). Tidak ada ID kendaraan.
- Masalah menurut dosen:
  1. Mobil yang terlihat di CCTV lebih dari 2 menit terhitung 2 kali (muncul di 2 snapshot menit).
  2. Kendaraan yang lewat di antara dua snapshot (59 detik sisanya) tidak pernah tercatat, jadi banyak kendaraan "tidak terdeteksi".
  3. Angka sekarang adalah **kepadatan sesaat**, bukan **jumlah kendaraan yang lewat (volume)**.

### Yang diminta dosen

1. Setiap kendaraan diberi **ID (tracking)**, sehingga kendaraan yang sudah dibaca AI tidak dihitung ulang.
2. Ada **garis hitung** per kamera yang menandai kendaraan masuk dan keluar (**IN / OUT**). Kendaraan dihitung satu kali saat melewati garis.
3. Pembuktian akurasi: **ambil 100 gambar**, hitung manual, bandingkan dengan hasil AI, apakah totalnya sama.
4. **Latih ulang (fine-tuning) model dengan data malam**, karena deteksi malam lemah (§13).

---

## Tugas

Kerjakan bertahap. Setelah setiap tahap: jalankan test, perbarui dokumentasi, lalu laporkan hasil ukur (angka asli, bukan perkiraan).

### Tahap 1: Tracking per kamera (ID kendaraan)

- Pakai **ByteTrack** (bawaan Ultralytics, `tracker="bytetrack.yaml"`, atau `supervision.ByteTrack` bila lebih mudah dipisah dari model). Jelaskan pilihanmu di `DECISIONS.md`.
- **Masalah arsitektur yang wajib diselesaikan:**
  - Tracker butuh frame berurutan dari kamera yang sama ke **state tracker yang sama**. Sekarang worker berjalan `--pool=threads --concurrency 3` dengan satu model per thread (`get_detector` memakai `threading.local`), jadi frame kamera 1 bisa diproses thread berbeda dan state tracker terpecah. Buat state tracker **per `camera_id`** (dict + lock, independen dari model per thread), atau arahkan tiap kamera ke satu thread/antrean tetap. Pilih yang paling sederhana dan jelaskan.
  - Frame harus diproses **sesuai urutan waktu**. Tolak/abaikan frame yang `captured_at`-nya lebih tua dari frame terakhir yang sudah masuk tracker kamera itu.
  - `take_latest` membuang frame lama dan `DETECTION_INTERVAL_SECONDS > 0` (mode CPU) menurunkan fps YOLO ke 1-2 fps. Ukur berapa fps minimum agar ID tidak sering berganti (ID switch). Atur `track_buffer` dan ambang matching sesuai fps nyata. Catat hasilnya.
  - Bila worker restart atau kamera putus, state tracker kamera itu di-reset (jangan menyambung ID lama).
- Kirim `track_id` di setiap kotak live (`live_frame`, SSE) supaya bisa digambar di dashboard/penampil (`scripts/tonton_tugu.py`).
- Pertimbangkan apakah `stopped_vehicle` dan `people_on_road` sebaiknya memakai `track_id` ini (§10 menyebut "tidak memakai pelacak"). Jangan ubah perilakunya di tahap ini, cukup catat usulan.

### Tahap 2: Garis hitung IN / OUT

- Tambah konfigurasi garis per kamera di `zones.json` (koordinat relatif 0..1, karena frame bisa 1280 atau 1920), contoh:

  ```json
  "1": {
    "areas": [...],
    "lines": [
      {"id": "arus_kiri", "p1": [0.10, 0.62], "p2": [0.48, 0.70], "in_direction": "down"},
      {"id": "arus_kanan", "p1": [0.52, 0.70], "p2": [0.92, 0.60], "in_direction": "up"}
    ]
  }
  ```

  Tambah mode gambar garis di `scripts/atur_zona.py`.
- Titik acuan kendaraan: **titik bawah tengah kotak** (posisi roda), sama dengan aturan zona sekarang.
- Kendaraan dihitung saat titik acuan **berpindah sisi** garis antara dua frame dan memotong segmen garis (bukan garis tak hingga). Arah dari tanda perkalian silang menentukan IN atau OUT.
- **Satu `track_id` hanya dihitung satu kali per garis.** Simpan di memori: `set(track_id)` yang sudah lewat per garis, dibersihkan saat track hilang.
- Cegah hitung ganda dari kotak yang bergetar di atas garis: pakai histeresis (misalnya titik harus berada minimal X% dari garis di kedua sisi) atau syarat minimal N frame di sisi baru.
- Kategori kendaraan per track: ambil **mayoritas label** selama track hidup (label YOLO bisa berganti mobil/truk antar frame).
- Kamera PTZ: bila sudut kamera berubah, garis tidak lagi pas. Minimal catat sebagai batasan; bila sempat, tambah deteksi perubahan sudut sederhana (bandingkan histogram/fitur frame dengan gambar acuan) yang menonaktifkan hitungan sementara.

### Tahap 3: Penyimpanan baru ke database

Jawab langsung kritik dosen: simpan **kejadian lewat garis**, bukan snapshot per menit.

- Migrasi `0005`: tabel `vehicle_crossings`
  - `id`, `camera_id`, `line_id`, `track_id`, `category`, `direction` (`in`/`out`), `crossed_at` (waktu frame), `confidence` (rata-rata conf track)
  - Unik: `(camera_id, line_id, track_id, crossed_at)` atau kunci idempoten lain, supaya retry tugas Celery tidak menggandakan baris.
- Tabel agregat `traffic_counts` per kamera per **15 menit** (atau per menit, pilih dan jelaskan): jumlah IN/OUT per kategori. Isi dengan Celery Beat seperti `hourly_stats`.
- **Tabel `detections` lama tetap dipakai** untuk kepadatan (jumlah kendaraan terlihat), karena `high_density` dan grafik sekarang bergantung padanya. Jelaskan perbedaannya di dokumentasi dan di UI:
  - **Kepadatan** = kendaraan yang terlihat dalam satu gambar (snapshot).
  - **Volume** = kendaraan unik yang melewati garis dalam periode tertentu (dari tracking).
- Endpoint API baru: `GET /api/cameras/<id>/traffic?from=&to=&bucket=15m` (volume IN/OUT per kategori) dan masukkan ke SSE (`event: crossing`).
- Hitung perkiraan jumlah baris per hari untuk 3 kamera dan bandingkan dengan 4.320 baris/hari sekarang.
- Dashboard: tampilkan garis IN/OUT dan ID kendaraan di live view, plus grafik volume per jam.

### Tahap 4: Validasi 100 gambar (permintaan dosen)

Buat `backend/scripts/validasi_100_gambar.py`:

1. Ambil 100 gambar dari ketiga kamera, campuran **siang dan malam** (misalnya 50 siang, 50 malam), jarak antar-gambar minimal 30 detik supaya tidak mirip. Simpan ke `data/validasi/<tanggal>/` (tidak masuk git).
2. Label manual: cukup **jumlah per kategori per gambar** (CSV `gambar, mobil, motor, bus, truk`), atau kotak lengkap (format YOLO) bila waktunya ada. Kotak lengkap lebih baik karena bisa dipakai untuk mAP dan fine-tuning.
3. Jalankan detector dengan pengaturan produksi pada 100 gambar yang sama.
4. Laporkan per kategori dan per kondisi (siang/malam):
   - Total manual vs total AI, selisih dan persen.
   - MAE per gambar dan akurasi hitung (`1 - |AI - manual| / manual`).
   - Bila ada kotak: precision, recall, mAP50.
   - Contoh gambar dengan selisih terbesar (simpan dengan kotak tergambar).
5. Tambah validasi **hitungan garis** (ini yang membuktikan masalah dosen terjawab): rekam 3 video pendek (misalnya 5 menit, siang/sore/malam), hitung manual kendaraan yang lewat garis, bandingkan dengan `vehicle_crossings`. Laporkan juga perbandingan dengan cara lama (snapshot per menit) supaya terlihat selisihnya.

### Tahap 5: Fine-tuning dengan data malam

1. Kumpulkan gambar dari ingest (siang dan malam, 3 kamera, jam berbeda, termasuk hujan bila ada). Target awal ±1.000-2.000 gambar, dengan porsi malam minimal 40%. Buat script pengumpul yang menyimpan 1 gambar per N detik per kamera.
2. Label kotak: mobil, motor, bus, truk (+ orang dan sepeda bila label bantu tetap dipakai). Gunakan CVAT, Label Studio, atau Roboflow, ekspor format YOLO. Boleh pakai pra-label dari YOLO26m lalu dikoreksi manual.
3. Bagi data per **hari/jam** (bukan acak per gambar) supaya gambar mirip tidak bocor ke data uji. Simpan satu set uji khusus malam.
4. Fine-tune `yolo26m` (dan `yolo26s` sebagai pembanding untuk server CPU, lihat §14) dengan Ultralytics, `imgsz=960`. Catat epoch, augmentasi, waktu latih, GPU.
5. Bandingkan model COCO vs model fine-tune pada set uji siang dan set uji malam (precision, recall, mAP50, akurasi hitung). Ganti `backend/models/yolo.pt` hanya bila lebih baik, lalu perbarui SHA-256 di `DECISIONS.md` §1.
6. Setelah fine-tune, uji ulang pilihan `conf` (§13 mencoba 0,15 dan CLAHE untuk malam) memakai label, bukan tebakan visual.

---

## Aturan kerja

- Jangan merusak fitur yang sudah ada: `high_density`, `camera_offline`, `stopped_vehicle`, `people_on_road`, statistik per jam, live view, Telegram.
- Tulis test untuk: logika lewat garis (arah, segmen, histeresis, satu kali per track), urutan frame per kamera, idempotensi simpan crossing, agregasi `traffic_counts`. Jalankan seluruh suite (`pytest`, butuh `TEST_DATABASE_URL`).
- Tambah bagian baru di `docs/DECISIONS.md` (§16 dst.) untuk setiap keputusan, dengan hasil ukur asli: fps tracking, ID switch, akurasi validasi.
- Semua pengaturan baru lewat `.env` (`TRACKING_ENABLED`, `TRACK_BUFFER`, `LINE_HYSTERESIS`, dll.) dan dicatat di `.env.example`. **Jangan pernah commit `backend/.env`.**
- Bahasa dokumentasi dan pesan untuk user: Bahasa Indonesia.
- Bila ada hal yang perlu keputusan dosen (misalnya interval agregasi, posisi garis, jumlah data latih), tulis sebagai pertanyaan di akhir laporan, jangan diputuskan diam-diam.

## Hasil akhir yang diharapkan

1. Live view menampilkan kotak + **ID kendaraan** + **garis IN/OUT** + hitungan berjalan.
2. Database menyimpan **setiap kendaraan yang lewat garis satu kali**, dengan arah dan kategori.
3. Laporan validasi 100 gambar (siang vs malam) dan validasi hitungan garis vs hitung manual.
4. Model fine-tune malam beserta perbandingan akurasinya dengan model COCO.
5. Penjelasan singkat untuk dosen: kenapa cara lama bisa menghitung ganda dan melewatkan kendaraan, dan bagaimana cara baru menyelesaikannya.
