# Catatan Keputusan

## 1. Model YOLO (2026-10-28)

| | |
|---|---|
| File | `yolo26m.pt` (YOLO26m, bobot COCO, belum dilatih ulang). Diganti dari YOLO26n pada 2026-11-02, lihat bagian 6 |
| Versi Ultralytics saat diuji | 8.4.191 |
| SHA-256 | `401cea9ab23ad19246ff7744859816bc599f350e93c9dd30367b6f0a0745d0b7` |
| Model sebelumnya | `yolo26n.pt`, SHA-256 `9b09cc8bf347f0fc8a5f7657480587f25db09b34bf33b0652110fb03a8ad4fef` |
| Lokasi di server | `backend/models/yolo.pt` (tidak masuk git, lihat `.gitignore`) |

Cara mendapatkan file, dari folder `backend` dengan venv aktif:

```bash
python -c "from ultralytics import YOLO; YOLO('yolo26m.pt')"
move yolo26m.pt models\yolo.pt        # Linux/macOS: mv yolo26m.pt models/yolo.pt
certutil -hashfile models\yolo.pt SHA256   # Linux/macOS: sha256sum models/yolo.pt
```

Pastikan SHA-256 sama dengan tabel di atas. Kalau model diganti (misalnya hasil fine tuning), perbarui tabel ini.

## 2. Pengaturan deteksi

Diukur dengan `VehicleDetector` backend pada video uji Malioboro (300 gambar) dan Hanoi (204 gambar), 5 gambar per detik, CPU i5-12450HX. Angka adalah rata-rata kendaraan terdeteksi per gambar. Video ini bukan CCTV Bandar Lampung, jadi hanya untuk uji fungsi. Akurasi tetap harus diukur di uji AI-01.

| Video | imgsz | conf | agnostic NMS | mobil | motor | bus | truk | total | ms/gambar |
|---|---|---|---|---|---|---|---|---|---|
| Malioboro | 640 | 0,70 | ya | 0,66 | 0,10 | 0,10 | 0,00 | 0,86 | 56 |
| Malioboro | 640 | 0,25 | ya | 2,10 | 1,08 | 0,18 | 0,09 | 3,45 | 64 |
| Malioboro | 640 | 0,25 | tidak | 2,16 | 1,09 | 0,19 | 0,22 | 3,66 | 58 |
| Malioboro | 960 | 0,25 | ya | 1,89 | 1,67 | 0,22 | 0,14 | 3,92 | 78 |
| Hanoi | 640 | 0,70 | ya | 0,28 | 0,00 | 0,06 | 0,00 | 0,34 | 74 |
| Hanoi | 640 | 0,25 | ya | 2,06 | 0,69 | 0,33 | 0,03 | 3,11 | 62 |
| Hanoi | 960 | 0,25 | ya | 1,99 | 1,24 | 0,37 | 0,04 | 3,64 | 87 |

Keputusan sementara (diperbarui di bagian 6 setelah diuji pada rekaman Seribu Wajah):

1. **`YOLO_CONFIDENCE=0.70` dipertahankan** karena nilai proposal. Catatan: pada nilai ini hampir semua motor tidak terdeteksi (0,10 per gambar di Malioboro, 0 di Hanoi), sedangkan 0,25 menangkap 4 kali (Malioboro) sampai 9 kali (Hanoi) lebih banyak kendaraan. Nilai akhir ditentukan bersama dosen setelah uji AI-01 pada rekaman Bandar Lampung.
2. **`YOLO_AGNOSTIC_NMS=true` dipertahankan** sesuai proposal Bab 5.2.1 d. Mematikannya hampir tidak menambah motor; tambahannya sebagian besar label truk ganda pada mobil yang sama.
3. **`YOLO_IMGSZ=640` dipertahankan.** Ukuran 960 menambah motor terdeteksi sekitar 55% di Malioboro, dengan waktu proses sekitar 1,2 sampai 1,4 kali. Layak dipakai kalau worker memakai GPU (`YOLO_DEVICE=0`).

## 3. Pengambilan gambar dari stream HLS

Sebelumnya `StreamReader` mengambil gambar menurut jam dinding. Stream HLS mengirim satu potongan beberapa detik sekaligus, sehingga hanya sekitar 2 gambar per potongan yang terambil. Hasil ukur pada siaran HLS uji selama 60 detik: **0,42 gambar per detik** (target 5).

Sekarang gambar dilepas mengikuti kecepatan asli video seperti pemutar siaran, lalu diambil tiap `FRAME_INTERVAL_SECONDS`. Hasil ukur setelah perubahan: **5,00 gambar per detik** pada siaran HLS yang sama dan 5,05 pada file video. Akibatnya gambar tertunda beberapa detik dari siaran, tetapi tidak makin tertinggal karena pembacaan disinkronkan ulang bila tertinggal lebih dari 2 detik.

## 4. Catatan lingkungan

1. `pip install -r requirements-ml.txt` membuat Ultralytics memasang `opencv-python` 5.0, yang menimpa `opencv-python-headless==4.11.0.86` di folder `cv2` yang sama. Setelah instal, jalankan `pip install --force-reinstall --no-deps opencv-python-headless==4.11.0.86` supaya versi yang dikunci yang terpakai.
2. Di Windows, path video lokal seperti `C:\video\a.mp4` sebelumnya dianggap URL dengan skema `c`, sehingga video tidak diulang dan pengujian `test_opencv_file_source_sampled_at_five_fps` gagal. Sudah diperbaiki di `pipeline/sources.py`.

## 5. Kamera Seribu Wajah lewat pemutar web (2026-11-02)

Permintaan langsung ke stream Seribu Wajah dijawab 401, tetapi halaman publik https://seribuwajah.bandarlampungkota.go.id/list memutar semua kamera untuk pengunjung tanpa login. Atas saran dosen pembimbing, ingest membuka halaman itu dengan browser headless (Playwright) seperti pengunjung biasa, mencari kamera, membuka monitor live, lalu menyalin gambar dari elemen `<video>` (1920x1080). Kodenya ada di `pipeline/browser_capture.py`. Bagian lain (pengambilan sampel, reconnect, Redis, Celery, YOLO) tidak berubah.

`stream_url` kamera ditulis dengan id kamera Seribu Wajah, misalnya `https://seribuwajah.bandarlampungkota.go.id/list?cctv=313`. Id diambil dari daftar kamera yang dimuat halaman tersebut.

| Kamera | Nama di Seribu Wajah | `stream_url` |
|---|---|---|
| CAM-01 | DEPAN SD 2 RAJABASA (PTZ) | `.../list?cctv=313` |
| CAM-02 | UNDERPASS UNILA (PTZ) | `.../list?cctv=310` |
| CAM-03 | TUGU ADIPURA 1 (PTZ) | `.../list?cctv=31` |

Instalasi di mesin ingest: `pip install -r requirements.txt`, lalu `playwright install chromium`. Alternatifnya, isi `BROWSER_CHANNEL=chrome` supaya ingest memakai Google Chrome yang sudah terpasang.

Hasil ukur di laptop i5-12450HX (CPU, tanpa GPU), 3 kamera sekaligus bersama satu worker Celery, `FRAME_INTERVAL_SECONDS=0.2`:

| | Hasil |
|---|---|
| Waktu membuka monitor | 6 sampai 8 detik per kamera |
| Gambar masuk antrean, 1 kamera saja | 5,0 per detik |
| Gambar masuk antrean, 3 kamera | 2,7 sampai 4,1 per detik per kamera |
| Hasil deteksi tersimpan | sekitar 1,5 per detik per kamera (worker CPU, sekitar 0,35 detik per tugas) |
| Putus sambung | 2 kali dalam sekitar 6 menit, masing-masing pulih sendiri dalam sekitar 13 detik |

Catatan:

1. Tiga browser dan YOLO berbagi CPU yang sama, sehingga target 5 gambar per detik per kamera belum tercapai saat 3 kamera berjalan bersamaan. Worker dengan GPU atau mesin terpisah untuk ingest akan membantu.
2. Ketiga kamera adalah PTZ, sehingga arah pandangnya bisa diubah operator.
3. Cara ini hanya memakai halaman publik. Izin resmi dari Diskominfo tetap perlu diurus sebelum sistem dipakai terus-menerus.

## 6. Deteksi motor pada CCTV Seribu Wajah (2026-11-02)

Dengan pengaturan lama (YOLO26n, `YOLO_IMGSZ=640`, `YOLO_CONFIDENCE=0.70`) hampir tidak ada motor yang terdeteksi di ketiga kamera. Pengujian memakai 60 gambar dari kamera 1-3 (20 per kamera, jarak 6 detik, siang hari). Pada 6 gambar, setiap kandidat motor dari semua pengaturan diperiksa manual, sehingga didapat 36 motor acuan. Motor yang parkir di area parkir Tugu Adipura tidak dihitung.

| Model | imgsz | conf | Motor tertangkap | Deteksi motor yang benar | ms/gambar CPU | ms/gambar GPU RTX 3050 |
|---|---|---|---|---|---|---|
| YOLO26n | 640 | 0,70 | 0% | - | 41 | 13 |
| YOLO26n | 640 | 0,35 | 19% | 100% | 41 | 13 |
| YOLO26n | 1280 | 0,25 | 42% | 94% | 128 | 17 |
| YOLO26s | 960 | 0,25 | 58% | 95% | 187 | 17 |
| YOLO26m | 960 | 0,70 | 25% | 100% | 480 | 35 |
| **YOLO26m** | **960** | **0,25** | **69%** | **93%** | 480 | **35** |
| YOLO26m | 1280 | 0,25 | 75% | 96% | 890 | 57 |

Hasil deteksi GPU sama persis dengan CPU; yang berbeda hanya waktunya. Motor acuan berasal dari kandidat model-model ini, jadi motor yang terlewat oleh semua model tidak terhitung dan persentase "tertangkap" cenderung terlalu tinggi. Angka ini perkiraan awal, bukan pengganti uji AI-01.

Keputusan:

1. **Model YOLO26m, `YOLO_IMGSZ=960`, `YOLO_CONFIDENCE=0.25`, `YOLO_DEVICE=0`.** Motor kecil di gambar 1920x1080 hilang bila gambar diperkecil ke 640, dan model nano tidak cukup kuat. Menurunkan conf saja tidak cukup (YOLO26n tetap 19%). Ini menyimpang dari proposal (Tabel 20 hanya varian n, conf 0,70), sehingga perlu persetujuan dosen.
2. **Worker harus memakai GPU.** Batas waktu 3 kamera x 5 gambar per detik adalah sekitar 66 ms per gambar. YOLO26m 960 butuh 35 ms di RTX 3050, sedangkan di CPU sekitar 480 ms. Cara memasang torch versi CUDA ada di `requirements-ml.txt`. Ukuran 1280 (57 ms) sedikit lebih akurat tetapi terlalu dekat dengan batas.

Hasil uji menyeluruh 3 kamera selama 2 menit (sekitar pukul 17.00, ingest Playwright + worker GPU di satu laptop):

| | Hasil |
|---|---|
| Hasil deteksi tersimpan | 2,4-2,5 per detik per kamera (sebelumnya 1,5 dengan CPU) |
| Waktu rata-rata satu tugas worker | 0,12 detik |
| Rata-rata motor per gambar | kamera 1: 20,7; kamera 2: 4,3; kamera 3: 4,1 |

Kamera 1 tinggi karena jam pulang sekolah: banyak motor penjemput menunggu atau parkir di tepi jalan depan SD 2 Rajabasa, dan semuanya ikut terhitung karena definisi hitungan adalah "kendaraan yang terlihat di gambar". Bila yang diinginkan hanya kendaraan di lajur jalan, perlu area hitung (ROI) per kamera.

Sisa motor yang terlewat sebagian besar motor bergerombol (terbaca satu kotak), motor kecil di kejauhan, dan motor yang tertutup mobil. Perbaikan berikutnya adalah fine tuning dengan gambar Seribu Wajah yang dikumpulkan lewat ingest Playwright, lalu diberi label.

## 7. Satu gambar per menit per kamera (2026-11-02)

Atas saran dosen pembimbing, ingest mengambil satu gambar per kamera setiap 60 detik (`FRAME_INTERVAL_SECONDS=60`). Gambar langsung dideteksi worker dan hasilnya disimpan ke PostgreSQL, lalu sistem menunggu menit berikutnya. Sebelumnya nilainya 0,2 (5 gambar per detik, sesuai proposal).

Pada percobaan pertama, monitor Seribu Wajah dibiarkan terbuka, sehingga tiga Chrome terus memutar video 1080p di antara pengambilan gambar. Karena itu `BrowserCapture` sekarang punya mode satu gambar: bila `FRAME_INTERVAL_SECONDS` 30 detik atau lebih, monitor dibuka hanya untuk mengambil satu gambar lalu ditutup lagi. Membuka monitor butuh 6-15 detik, sehingga jarak antar-gambar 49-76 detik dengan rata-rata 60 detik. Worker juga menjalankan satu deteksi kosong saat mulai (`celery_worker.py`), karena deteksi pertama di GPU lambat (sekitar 30 detik) dan membuat gambar pertama basi.

Hasil uji 3 kamera selama sekitar 4 menit (YOLO26m, GPU). Beban CPU laptop tanpa CitySight saat itu sudah sekitar 44% karena aplikasi lain, sehingga angka CPU hanya perbandingan kasar:

| | 5 gambar per detik | 1 gambar per menit, monitor terbuka | 1 gambar per menit, mode satu gambar |
|---|---|---|---|
| Baris tersimpan per kamera | sekitar 2,4 per detik | 1 per menit | 1 per menit (jarak 49-76 detik) |
| Baris per hari untuk 3 kamera | sekitar 620 ribu | 4.320 | 4.320 |
| Beban CPU laptop | 51-79% | rata-rata 45% | rata-rata 27% (2-54%) |
| Data pertama setelah dinyalakan | - | 1-2 menit | 10-18 detik |

Catatan:

1. Nyalakan worker sebelum ingest. Worker butuh sekitar 15 detik untuk siap; gambar yang menunggu lebih dari `FRAME_MAX_AGE_SECONDS` (5 detik) dibuang sebagai gambar basi.
2. Waktu yang disimpan adalah saat gambar diambil, bukan awal menit.
3. Hitungan tetap berarti "kendaraan yang terlihat di satu gambar". Satu gambar per menit adalah sampel, bukan jumlah kendaraan yang lewat dalam satu menit.
4. Jumlah baris per hari yang jauh lebih kecil memudahkan pemakaian basis data cloud (lihat rancangan arsitektur cloud).


## 8. Indikasi anomali (2026-11-05)

Dengan satu gambar per menit, kendaraan tidak bisa dilacak dan kejadian seperti tabrakan (beberapa detik) hampir pasti terlewat. Model YOLO juga hanya mengenal benda, bukan kejadian. Karena itu backend tidak mendeteksi "kecelakaan", tetapi **indikasi anomali** dari akibatnya. Operator yang memastikan lewat CCTV.

| Jenis (`type`) | Aturan | Kemungkinan artinya |
|---|---|---|
| `high_density` | Semua gambar dalam 4 menit terakhir (minimal 3 gambar) berisi kendaraan sebanyak minimal `max(15, 2 x biasanya)`. Indikasi selesai bila semua gambar dalam 4 menit terakhir di bawah ambang yang memicunya. | Macet, kecelakaan, acara, jalan ditutup |
| `camera_offline` | Kamera aktif tidak punya gambar yang terdeteksi selama 5 menit. Penyebab dibaca dari status stream di Redis (ingest mati, sumber CCTV gagal dibuka, atau worker gagal). Selesai saat gambar masuk lagi. | Kamera atau server Seribu Wajah mati, layanan CitySight mati |

"Biasanya" adalah median `hourly_stats.avg_vehicle` kamera itu selama 14 hari terakhir pada jam yang sama (WIB). Bila jam yang sama belum punya minimal 3 jam data, dipakai median semua jam. Bila keduanya kurang dari 3 jam data, `high_density` tidak dicek. Jam yang sedang berjalan tidak ikut dihitung, supaya kemacetan yang sedang terjadi tidak menaikkan ambangnya sendiri. Semua angka bisa diubah lewat `ANOMALY_*` di `.env`.

Pengecekan:

1. `high_density` dicek worker setelah setiap gambar tersimpan. Gagalnya pengecekan tidak membatalkan hasil deteksi.
2. `camera_offline` dicek Celery Beat setiap menit (`citysight.check_anomalies`, antrean `stats`). Selama 5 menit pertama setelah worker menyala, pengecekan hanya menutup indikasi, karena kamera belum sempat mengirim gambar. Kamera yang dinonaktifkan atau dihapus menutup indikasinya.
3. Hanya ada satu indikasi aktif per kamera per jenis (indeks unik `uq_anomalies_active`).

Peringatan dikirim ke `GET /api/anomalies`, ke stream SSE (`event: anomaly`), dan ke Telegram bila `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID` diisi. Untuk `high_density`, Telegram juga menerima foto gambar yang memicunya.

Batasan:

1. `hourly_stats` hanya terisi bila Celery Beat berjalan, atau diisi manual dengan `flask --app wsgi stats aggregate --from ... --to ...`. Tanpa itu, `high_density` tidak punya pembanding.
2. Hitungan "kendaraan terlihat" masih termasuk motor parkir dan penjemput (lihat bagian 6), dan kamera PTZ yang berputar atau zoom mengubah jumlah kendaraan yang terlihat. Keduanya bisa memicu `high_density` palsu.
3. Ambang 2x dan minimal 15 kendaraan adalah tebakan awal dari data 2 November, belum diuji pada kejadian nyata.

## 9. Stream tetap berjalan, penyimpanan tetap satu baris per menit (2026-11-05)

Bagian 7 ternyata salah tafsir: yang dimaksud satu per menit adalah **penyimpanan** ke PostgreSQL, bukan pengambilan gambar. Dengan mode satu gambar, monitor Seribu Wajah ditutup di antara gambar, sehingga tidak ada tampilan langsung dan kejadian di antara dua gambar tidak terlihat.

Sekarang:

| | Bagian 7 | Sekarang |
|---|---|---|
| `FRAME_INTERVAL_SECONDS` | 60 (mode satu gambar) | **0,2** (monitor terbuka terus, target 5 gambar per detik) |
| Deteksi YOLO | 1 per menit | **Setiap gambar yang diambil** |
| SSE `event: detection` | 1 per menit | Setiap gambar, dengan `"stored": true/false` |
| Baris `detections` | 1 per kamera per menit | **Tetap 1 per kamera per menit** (`DETECTION_SAVE_INTERVAL_SECONDS=60`) |

Yang disimpan adalah gambar pertama yang terdeteksi pada setiap menit jam dinding per kamera (kunci Redis `camera:saved:<id>:<menit>`, atomik bila worker lebih dari satu). Arti hitungan tidak berubah: kendaraan yang terlihat di satu gambar. Statistik per jam dan indikasi anomali (bagian 8) tetap memakai baris yang tersimpan. Bila penyimpanan gagal karena basis data, kunci dilepas supaya gambar berikutnya di menit yang sama dicoba lagi.

Akibatnya beban kembali seperti 5 gambar per detik: worker perlu GPU untuk YOLO26m 960 (bagian 6). Di CPU (sekitar 480 ms per gambar) hanya sekitar 2 gambar per detik untuk satu kamera, sehingga rancangan VM cloud tanpa GPU perlu ditinjau ulang. Mode satu gambar tetap tersedia dengan `FRAME_INTERVAL_SECONDS` 30 atau lebih.

Hasil ukur 3 kamera sekaligus (2026-11-05 sekitar 15.45, YOLO26m 960 di GPU RTX 3050, 40 detik):

| Kamera | Diambil dari stream | Dideteksi, worker `--pool=solo` | Dideteksi, worker `--pool=threads --concurrency 3` |
|---|---|---|---|
| 1 | 4,3-4,6 fps | 2,7 fps | 3,9 fps |
| 2 | 3,9-4,1 fps | 2,6 fps | 4,0 fps |
| 3 | 4,9-5,0 fps | 2,7 fps | 4,3 fps |

Dengan satu thread, worker mengerjakan frame ketiga kamera bergantian (sekitar 8 frame per detik total), sehingga menjadi batas. Dengan 3 thread (satu model YOLO per thread, VRAM sekitar 1,4 GB), deteksi hampir menyamai kecepatan pemutar web Seribu Wajah, yang kini menjadi batasnya. Setiap kamera tetap menyimpan satu baris per menit. Beban CPU laptop 86-91%, sebagian besar karena tiga Chrome memutar video 1080p dan aplikasi lain. Jalankan worker dengan:

    celery -A celery_worker.celery worker -Q detection,stats --pool=threads --concurrency 3 -l info

Tampilan langsung: setelah setiap deteksi, worker menimpa hash Redis `camera:live:<id>` (berlaku 30 detik) berisi JPEG gambar itu dan kotak yang ia hitung (`category`, `conf`, `box` [x1, y1, x2, y2] relatif 0..1, lihat `pipeline/live_frame.py`). Penampil cukup menggambar kotak itu tanpa menjalankan YOLO kedua, sehingga kotak di layar sama persis dengan yang dihitung. Dengan penampil terbuka, deteksi tetap 3,6-4,0 fps per kamera untuk 3 kamera (sebelumnya turun ke sekitar 2,7 fps karena penampil menjalankan YOLO sendiri). Data yang sama bisa dipakai untuk tampilan live di dashboard.

## 10. Indikasi kendaraan berhenti tidak wajar (2026-11-18, percobaan)

Jenis anomali ketiga, `stopped_vehicle` (migrasi `0003`): kendaraan yang diam di tempat selama `ANOMALY_STOPPED_SECONDS` (bawaan 120 detik) **di dalam zona jalan kamera itu**, sementara kendaraan lain di zona tetap bergerak. Ini indikasi mogok, kecelakaan, atau parkir sembarangan di lajur. Seperti jenis lain, operator yang memastikan.

Cara kerja (`pipeline/stopped_vehicle.py`, dihitung worker pada setiap frame live, sekitar 4 fps):

1. Hanya kotak yang titik bawah tengahnya (tempat roda) ada di zona yang diperhatikan. Zona per kamera digambar dengan `python scripts/atur_zona.py --kamera <id>` dan disimpan di `ANOMALY_ZONES_FILE` (bawaan `backend/zones.json`, tidak masuk git karena id kamera berbeda per basis data). Kamera tanpa zona tidak dicek.
2. Tidak memakai pelacak. Kendaraan yang diam kotaknya tetap di tempat, jadi setiap kotak dicocokkan dengan kotak saat kendaraan itu pertama diam (IoU minimal 0,5). Kendaraan yang tertutup kendaraan lain sampai 20 detik tetap dianggap sama.
3. Kendaraan dihitung diam hanya bila terlihat di minimal 70% frame sejak pertama diam. Titik yang terus dilewati kendaraan berbeda hanya sesekali terisi, sehingga tidak terbaca sebagai satu kendaraan yang diam.
4. Peringatan hanya muncul bila ada kendaraan yang bergerak di zona dalam 30 detik terakhir. Antrean lampu merah atau macet total (semua diam) tidak memicu peringatan.
5. Peringatan selesai 30 detik setelah kendaraan itu tidak lagi terbaca diam. Bila worker dinyalakan ulang, peringatan yang masih terbuka ditutup karena keadaan sebelumnya hilang; bila kendaraan masih diam, peringatan muncul lagi setelah batas waktu. Kamera mati atau dinonaktifkan juga menutupnya.
6. Telegram menerima foto dengan kotak merah di kendaraan yang diam.

Batasan percobaan ini:

1. Kamera Seribu Wajah adalah PTZ. Bila kamera berputar atau zoom, zona tidak lagi pas dengan jalan dan kendaraan parkir bisa masuk zona. Belum ada pendeteksi perubahan sudut kamera.
2. Keadaan disimpan di memori proses worker. Dengan lebih dari satu proses worker, satu kamera bisa ditangani proses yang berbeda dan hitungannya terpecah.
3. Belum diuji pada kejadian nyata di Bandar Lampung. Pengujian awal memakai video CCTV statis berisi kendaraan mogok atau kecelakaan.

## 11. Indikasi orang di badan jalan (2026-11-24, percobaan)

Uji video kecelakaan motor (bagian 10) menunjukkan motor yang jatuh biasanya diangkat dalam hitungan detik, sedangkan orang-orang berlari ke lajur dan tinggal di sana. Karena itu ditambahkan jenis anomali keempat, `people_on_road` (ikut migrasi `0003`): minimal `ANOMALY_PEOPLE_MIN` orang (bawaan 3) yang **tidak sedang menaiki kendaraan** berada di zona jalan selama `ANOMALY_PEOPLE_SECONDS` (bawaan 10 detik). Ini indikasi kecelakaan, kerumunan, tawuran, atau penutupan jalan. Zona yang dipakai sama dengan `stopped_vehicle`.

Perubahan detektor: YOLO kini juga mendeteksi kelas `person` (`YOLO_PERSON_CLASS=person`; kosongkan untuk mematikan). Orang tidak pernah masuk hitungan kendaraan. NMS lintas kelas tidak lagi dijalankan di `predict()`, karena kotak pengendara akan menghapus kotak motornya. `predict()` menjalankan NMS per kelas, lalu NMS lintas kelas dijalankan sendiri khusus antar kendaraan. Pada 49 gambar (14 gambar malam Seribu Wajah dan 35 frame video uji), hitungan mobil, motor, bus, dan truk **sama persis** dengan sebelum perubahan (126/161/29/29).

Cara kerja (`pipeline/people_on_road.py`, setiap frame live):

1. Orang dihitung bila titik bawah tengah kotaknya (kaki) ada di zona.
2. Orang yang minimal 50% kotaknya berada di dalam kotak kendaraan dianggap pengendara atau penumpang dan tidak dihitung.
3. Dalam jendela `ANOMALY_PEOPLE_SECONDS`, minimal 70% frame harus berisi cukup orang. Penyeberang jalan yang lewat beberapa detik tidak memicu.
4. Peringatan selesai 30 detik setelah syarat tidak terpenuhi lagi. Foto Telegram diberi kotak merah pada orang-orang itu.

Hasil uji video *Kecelakaan Rombongan RX King di Pacitan* (video berita yang dipotong dan diputar ulang setiap 8-20 detik):

| Syarat | Hasil |
|---|---|
| 3 orang, 10 detik (bawaan) | Tidak muncul. Jumlah orang di lajur 0-4 dan terputus oleh potongan video |
| 3 orang, 5 detik | Muncul di detik 32 dan 49 (5 orang) |
| 2 orang, 8 detik | Muncul di detik 30, 35, 46, dan 62 (4-5 orang) |

Pada kejadian nyata, orang biasanya tinggal di lajur beberapa menit untuk menolong, jadi syarat bawaan diperkirakan cukup. Ini belum dibuktikan dengan rekaman utuh.

Batasan:

1. Pengendara yang motornya tidak terdeteksi (tertutup kendaraan lain) terhitung sebagai orang di lajur.
2. Juru parkir, polisi lalu lintas, atau pedagang yang memang biasa berdiri di lajur bisa memicu peringatan. Keluarkan tempat mereka dari zona.
3. Batasan zona dan kamera PTZ sama dengan bagian 10.

Uji kedua: video *"Terekam CCTV! kompilasi kecelakaan motor dijalan terbaru 2025"* (7 potongan dari CCTV yang berbeda, 22-40 detik per potongan), pengaturan bawaan (3 orang, 10 detik). Potongan #2 adalah CCTV lebar dengan zona yang digambar hanya di aspal. Potongan lain berupa video vertikal sempit, jadi zonanya seluruh gambar dan penyeberang di trotoar ikut terhitung; hasilnya hanya perkiraan.

| Potongan | Durasi | Orang di lajur (maks) | Peringatan orang di badan jalan |
|---|---|---|---|
| #2 dua motor, satu jatuh (zona cermat) | 40 dtk | 9 | Muncul 15 dtk setelah potongan mulai (5 orang: 2 korban, 3 petugas) |
| #3 penyeberang tertabrak | 30 dtk | 11 | Muncul setelah 23 dtk |
| #4 motor kencang menabrak | 23 dtk | 9 | Muncul setelah 10 dtk |
| #5 belok tanpa sein, diserempet | 31 dtk | 6 | Tidak muncul |
| #6 dua pengendara jatuh | 22 dtk | 7 | Muncul setelah 16 dtk |
| #7 pengendara jatuh dua kali | 23 dtk | 13 | Muncul setelah 9 dtk |
| #8 pengendara jatuh | 28 dtk | 11 | Muncul setelah 9 dtk |

Pada video yang sama, kendaraan paling lama diam hanya 2-31 detik, jauh di bawah batas `stopped_vehicle` (120 detik). Ini menguatkan bahwa untuk kecelakaan motor, tanda yang dapat diandalkan adalah orang di lajur, bukan kendaraan diam.

Yang belum diuji: seberapa sering peringatan muncul **tanpa** kecelakaan pada lalu lintas Seribu Wajah biasa (peringatan palsu). Zona kamera 1-3 sudah digambar di `backend/zones.json` dari gambar 18 November.

## 12. Uji lalu lintas biasa di Seribu Wajah (2026-11-24, 15.28 sampai sore)

Kedua indikasi live (`stopped_vehicle`, `people_on_road`) dijalankan pada 3 kamera Seribu Wajah tanpa kejadian khusus, untuk mencari peringatan palsu. Setiap peringatan dicatat beserta fotonya (`deteksi_kendaraan\catat_anomali.py`). Temuan dan perbaikannya:

| Temuan | Penyebab | Perbaikan |
|---|---|---|
| "Orang di badan jalan" dari pengendara motor (kamera 1) | Badan pengendara menjulang di atas motor; kotak orang hanya 30-70% tertutup kotak motor, jadi aturan "minimal 50% tertutup" gagal | Orang dianggap pengendara bila titik bawah kotaknya (tempat duduk/kaki) ada di dalam kotak kendaraan. Pada 60 detik lalu lintas, rata-rata "pejalan kaki di lajur" turun ke 0,06-0,37 per frame (maksimal 2-3) |
| Kendaraan kecil di ujung jauh jalan dianggap diam | Di kejauhan kendaraan berbeda tampak menumpuk di titik yang sama | Kotak yang tingginya di bawah `ANOMALY_MIN_BOX_HEIGHT` (6% tinggi gambar) diabaikan oleh kedua indikasi. Sisa "pejalan kaki" yang salah hitung umumnya setinggi 4-5% |
| Motor parkir di tepi jalan, penjemput depan SD, skuter di samping gerobak | Batas zona menempel ke trotoar | Batas zona digeser menjauhi tepi jalan (kamera 1 dan 2) |
| Truk yang mengantre di arus kiri kamera 1 dianggap diam, karena arus kanan lancar | Satu zona untuk dua arah, sehingga "kendaraan lain bergerak" terpenuhi oleh arah sebaliknya | Zona boleh berisi beberapa area (satu per arah). Syarat "kendaraan lain bergerak" dicek di area yang sama. Kamera 1 dibagi menjadi arus kiri dan arus kanan |

Satu peringatan dinilai benar: mobil MPV berhenti sekitar 8 menit di tepi lajur kiri kamera 1 (16.11-16.19). Tepi lajur sengaja tetap di dalam zona, karena mobil mogok biasanya menepi ke sana.

Tambahan (16.30): di bagian jauh tepi kiri kamera 1, bus dan pikap tiga kali berhenti di titik yang sama (tempat naik/turun penumpang). Batas jauh area arus kiri dinaikkan dari 24% ke 30% tinggi gambar. Ditemukan juga bahwa kotak yang terpotong tepi bawah gambar terbaca di luar zona, karena titik bawahnya tepat di garis batas; `in_zone` kini menggeser titik itu sedikit ke dalam.

Tambahan (16.50): saat jam pulang sekolah, arus kanan kamera 1 dipenuhi belasan motor penjemput yang diam berjajar, sementara motor lain menyelip pelan, sehingga motor yang diam dilaporkan. Mogok atau kecelakaan biasanya hanya menyisakan satu atau dua kendaraan diam, sedangkan macet dan penjemputan membuat banyak kendaraan diam bersamaan. Aturan baru: bila dalam satu area ada minimal `QUEUE_MIN_VEHICLES` (3) kendaraan yang sudah diam 30 detik, area itu dianggap antrean, macet, atau penjemputan, dan tidak dilaporkan. Konsekuensinya, mogok yang terjadi di tengah kemacetan juga tidak dilaporkan; kemacetan itu sendiri tertangkap oleh `high_density`.

Temuan lain yang belum diperbaiki: di kamera 2, tiga pejalan kaki (kemungkinan mahasiswa) berjalan beriringan menyusuri tepi jalan lebih dari 10 detik dan memicu `people_on_road`. Usulan perbaikannya: hanya menghitung orang yang tinggal di sekitar satu titik, bukan yang terus berpindah.

Tambahan (17.20), setelah peringatan palsu "orang di badan jalan" karena rombongan anak SD menyeberang (kamera 1), pejalan kaki berjalan beriringan (kamera 2), dan orang bersiap naik motor:

1. `people_on_road` kini mengikuti setiap orang dari posisi kakinya. Yang dihitung hanya orang yang **bertahan** dalam radius 2 kali tinggi badannya dari posisi pertama, terlihat di minimal 60% frame. Orang yang berjalan terus tidak pernah dihitung.
2. `ANOMALY_PEOPLE_SECONDS` bawaan dinaikkan dari 10 ke **30 detik**. Rombongan menyeberang dan orang yang bersiap naik motor biasanya selesai dalam 10-20 detik, sedangkan setelah kecelakaan orang bertahan beberapa menit. Akibatnya, potongan video kecelakaan pendek (22-40 detik) di bagian 11 kemungkinan besar tidak lagi memicu peringatan.
3. Pemeriksaan bisa dimatikan per kamera: `{"<id>": {"areas": [...], "disabled": ["stopped_vehicle"]}}`. Kamera 1 berada dekat pom bensin (bus dan truk antre solar), tempat parkir motor di kedua tepi, dan penjemput SD 2 Rajabasa, sehingga `stopped_vehicle` dimatikan di sana. Kamera 1 tetap memakai `people_on_road`, `high_density`, dan `camera_offline`.

Tambahan (19.20), pengamatan malam:

1. Kamera 2, 18.15 dan 19.16: motor parkir untuk nongkrong di tepi pulau taman. Jalur selebar sekitar satu motor di sepanjang tepi pulau dikeluarkan dari zona. Ditemukan juga bug: area kendaraan dicatat sekali saat pertama terlihat, sehingga setelah zona diubah, skuter yang sudah di luar zona tetap dilaporkan 14 menit. Area kini diperbarui setiap frame.
2. Kamera 3, 19.19: rombongan pesepeda menunggu di zebra cross terhitung sebagai "orang di badan jalan", karena sepeda tidak dideteksi. Detektor kini juga mendeteksi `bicycle` sebagai label bantu: tidak dihitung sebagai kendaraan dan tidak bisa memicu `stopped_vehicle`, tetapi orang di atas sepeda dianggap pengendara. Hitungan kendaraan pada 49 gambar pembanding tetap sama (126/161/29/29). Pojok zebra cross kanan bawah kamera 3 juga dikeluarkan dari zona.

## 13. Konfirmasi operator, foto peringatan, jadwal per kamera, dan percobaan malam (2026-11-24 malam)

**Konfirmasi operator** (migrasi `0004`): setiap anomali bisa ditandai benar atau salah lewat `POST /api/anomalies/<id>/review`, beserta catatan, peninjau, dan waktu. `GET /api/anomalies/review-summary` menghitung ketepatan (benar / ditinjau) per kamera dan per jenis. Inilah kunci jawaban untuk menilai aturan sekarang dan pemeriksa otomatis (misalnya model AI) nanti. Sebelum tombol di dashboard ada, peninjauan dilakukan dengan `python scripts/tinjau_anomali.py`. Detail API untuk frontend: `docs/API_ANOMALI.md`.

**Foto peringatan**: foto yang diberi kotak merah kini disimpan backend di `ANOMALY_PHOTO_DIR` (bawaan `backend/data/anomaly_photos`, tidak masuk git) dan disajikan di `GET /api/anomalies/<id>/photo`, supaya operator di dashboard bisa menilai.

**Jadwal per kamera**: pemeriksaan bisa dimatikan pada jam tertentu (WIB), misalnya `"disabled_hours": {"stopped_vehicle": ["18:00-06:00"]}`. Kamera 2 (Underpass Unila) memakainya karena malam sampai subuh banyak orang nongkrong dan parkir di sana. `people_on_road` tetap aktif di malam hari, karena malam termasuk jam rawan kecelakaan.

**Percobaan deteksi malam** (15 gambar live dari 3 kamera, sekitar 19.30, YOLO26m):

| Cara | Kendaraan terdeteksi | Motor | ms/gambar* |
|---|---|---|---|
| Biasa (conf 0,25, 960) | 111 | 26 | ~150 |
| CLAHE (kontras lokal) | 116 (+5%) | 29 | 135 |
| Gamma 0,7 (diterangkan) | 94 (-15%) | 19 | 149 |
| conf 0,15 | 144 (+30%) | 39 (+50%) | 159 |
| imgsz 1280 | 118 (+6%) | 39 (+50%) | 224 |

\* GPU dipakai bersama worker yang sedang berjalan.

Tanpa label manual, belum diketahui berapa tambahan deteksi yang benar. Dari pengecekan visual, conf 0,15 menangkap motor yang buram karena bergerak, tetapi juga menambah kotak kecil di kejauhan. imgsz 1280 menambah motor kecil, tetapi lebih lambat dan sempat kehilangan motor buram di dekat kamera. Gamma memperburuk hasil. Belum ada pengaturan yang diubah; keputusannya menunggu pengukuran dengan gambar malam berlabel (bersamaan dengan fine-tuning).

## 14. Server tanpa GPU: tampilan 5 fps, YOLO lebih jarang (2026-12-01, percobaan)

VPS dengan GPU sekitar Rp6-9 juta per bulan, jadi disiapkan jalan untuk server yang hanya punya CPU sambil tetap menampilkan 5 fps di 3 kamera.

**Gambar kamera 1280 piksel**: Chrome kini menyalin frame Seribu Wajah paling lebar 1280 piksel (`CAPTURE_MAX_WIDTH` di `browser_capture.py`), bukan 1920. YOLO memakai 960, jadi akurasi tidak turun, sedangkan setiap langkah sesudahnya (JPEG di Chrome, base64, decode, Redis, worker) sekitar 2,25 kali lebih ringan. Dengan 3 kamera, CPU laptop turun dari 90-97% ke sekitar 70% dan hasil worker naik dari 2,1-2,5 ke 3,4-4,4 gambar per detik per kamera. Pemicu awalnya: kamera 1 dan 3 sempat beku saat RAM hampir habis; flag Chrome dari commit 90c8513 diuji dan bukan penyebabnya.

**`DETECTION_INTERVAL_SECONDS`** (bawaan 0 = YOLO di setiap frame, seperti sebelumnya). Bila > 0, misalnya 0,5:
- ingest tetap mengambil frame tiap `FRAME_INTERVAL_SECONDS` dan menyimpan setiap frame sebagai pratinjau (`camera:preview:<id>`), tetapi mengirim tugas YOLO paling sering tiap interval itu per kamera;
- `live_frame.read` mengembalikan pratinjau terbaru dengan kotak dan hitungan dari deteksi terakhir (`meta.boxes_at`); kotak yang lebih tua dari 3 detik tidak digambar;
- penyimpanan per menit dan indikasi anomali tidak berubah (aturannya berbasis detik, bukan jumlah frame).

**Uji CPU** (laptop i5-12450HX, GPU disembunyikan, 60 gambar malam 3 kamera, dibandingkan dengan YOLO26m GPU sebagai acuan, bukan label manual):

| Model (imgsz 960) | YOLO saja, 8 thread | Cocok dengan acuan | Motor | Sistem lengkap 3 kamera (Chrome ikut jalan) |
|---|---|---|---|---|
| YOLO26n | 15,1 gambar/s | 56% | 47% | YOLO 2,0 fps/kamera, kotak tertinggal ~0,6 s |
| YOLO26s | 6,5 gambar/s | 74% | 80% | YOLO 1,0 fps/kamera, kotak tertinggal ~1,4 s |
| YOLO26m | 2,2 gambar/s | acuan | acuan | tidak diuji (terlalu lambat) |

Tampilan tetap 5,0 fps di ketiga kamera pada kedua uji. OpenVINO (dipaksa `intel:cpu`) justru lebih lambat daripada PyTorch di laptop Windows ini. Belum diuji: gambar siang, dan vCPU VPS yang biasanya lebih lambat daripada core laptop. Langkah berikutnya: fine-tuning model kecil dengan gambar Seribu Wajah.

## 15. Penangkapan kamera via HLS/FFmpeg, alternatif ringan Playwright (2026-12-02)

Kamera Seribu Wajah sekarang bisa ditangkap dengan dua cara, dipilih global lewat
`SERIBU_CAPTURE_MODE`:

- **`browser` (bawaan):** Playwright + Chrome headless, satu Chrome per kamera. Berat
  (lihat bagian 14). Tetap dipertahankan sebagai fallback.
- **`hls`:** membaca langsung stream HLS kamera dengan **ffmpeg sistem** sebagai
  subprocess, tanpa Chrome. Jauh lebih ringan (RAM & CPU).

**OpenCV tidak dihapus.** Proyek tetap memakai `opencv-python-headless` untuk encode/
decode JPEG, baca file/RTSP (`cv2.VideoCapture`), dan menggambar zona/box. Mode HLS
hanya **menambah** kebutuhan ffmpeg sistem, bukan mengganti OpenCV.

**Kenapa subprocess ffmpeg, bukan `cv2.VideoCapture`:** ffmpeg yang dibundel paket
`opencv-python` di Windows dibangun tanpa HTTPS/TLS, jadi tak bisa membuka stream
`https://...index.m3u8` sama sekali (diverifikasi 2026-12-02: cv2 gagal instan, sedangkan
`requests` dan ffmpeg sistem sama-sama dapat 200). Karena itu mode HLS memanggil ffmpeg
sistem (di PATH, atau env `FFMPEG_BINARY`), membaca frame BGR mentah dari stdout-nya.

**Autentikasi stream:** host stream membalas 401 untuk permintaan anonim; situs publik
membukanya dengan cookie `stream_token` berumur ~3 jam yang diberikan API daftar kamera
untuk `x-api-key` (`SERIBU_API_KEY`). Cookie itu dikirim ke ffmpeg sebagai header. `.m3u8`
diambil dari origin utama (`seribuwajah...`), bukan subdomain `stream-new...` yang membalas
525.

**Prasyarat:**
- ffmpeg sistem dengan TLS. Windows: `winget install Gyan.FFmpeg`. Linux/VPS: `apt install ffmpeg`.
- `SERIBU_CAPTURE_MODE=hls` + `SERIBU_API_KEY` terisi. Tanpa ffmpeg, mode hls gagal-connect
  dan jatuh ke loop reconnect StreamReader.

**Tetap jalan tanpa perubahan:** zona jalan (koordinat relatif 0..1), semua aturan anomali
(berbasis detik), penyimpanan per menit, foto peringatan, review operator, SSE, dan Telegram.
Yang berganti hanya sumber frame; pipeline sesudahnya identik. Ukuran frame diseragamkan ke
lebar maks 1280 (`CAPTURE_MAX_WIDTH`), sama seperti mode browser.

**Kesiapan 24/7:** ffmpeg dijalankan dengan `-re` (mengikuti irama real-time seperti
pemutar), plus `-reconnect`. Sesi didaur ulang tiap `SERIBU_SESSION_MAX_SECONDS` (bawaan
9000 dtk = 2,5 jam, di bawah umur token ~3 jam) agar selalu memakai token segar; saat daur
ulang, `grab()` melaporkan putus dan StreamReader membuka ulang dengan token baru. Untuk
soak test cepat tanpa menunggu berjam-jam: set `SERIBU_SESSION_MAX_SECONDS=60` sebelum
menjalankan proses, lalu amati siklus re-autentikasi di log.

## 16. Pelacakan kendaraan per kamera, tahap 1 dari hitungan volume (2026-12-10, percobaan)

Dosen menilai hitungan sekarang (satu gambar per menit, bagian 9) bukan volume: mobil yang terlihat lebih dari 2 menit terhitung dua kali, dan kendaraan yang lewat di antara dua gambar tidak terhitung. Rencana perbaikannya ada 5 tahap: pelacakan (ID per kendaraan), garis hitung IN/OUT, tabel `vehicle_crossings`, validasi 100 gambar, dan fine-tuning malam. Bagian ini berisi tahap 1.

**Yang dibuat** (`pipeline/tracking.py`):

1. **Pelacak berbasis jarak, bukan ByteTrack.** Spesifikasi awal menyebut ByteTrack, tetapi hasil ukur di bawah menunjukkan ByteTrack hanya memberi ID ke sekitar separuh kendaraan pada laju deteksi produksi (target 5 fps per kamera; EC2 sekarang sekitar 3 fps). Cara kerja pelacak jarak pada setiap frame:
   - Posisi setiap kendaraan ditebak dari posisi terakhir ditambah kecepatan dikali selang waktu. Kecepatan dihitung dari posisi selama 1 detik terakhir.
   - Jarak tebakan ke setiap kotak baru diukur dalam satuan ukuran kotak (1 = selebar kotak ke samping atau setinggi kotak ke atas/bawah), sehingga kendaraan dekat dan jauh dinilai sama.
   - Pasangan ditolak bila jaraknya lebih dari `TRACK_MAX_DISTANCE` (1,5; atau `TRACK_MAX_DISTANCE_NEW` 2,5 untuk kendaraan yang baru terlihat sekali dan belum punya kecepatan), atau bila tinggi kotaknya berubah lebih dari 2 kali.
   - Pasangan terdekat dipasangkan lebih dulu. Kotak yang tersisa menjadi kendaraan baru, jadi **setiap kotak kendaraan langsung mendapat ID** di frame pertama ia terlihat.
   - Kendaraan yang tidak terlihat selama `TRACK_BUFFER_SECONDS` (2 detik) dilupakan.

   Posisi yang dipakai adalah titik bawah-tengah kotak (tempat roda), sama dengan titik untuk zona jalan dan garis hitung. Pelacak ini tidak butuh paket tambahan.
2. **Satu pelacak per kamera, terpisah dari model YOLO.** Worker punya satu model per thread (bagian 9), dan frame satu kamera bisa jatuh ke thread mana saja. Karena itu pelacak disimpan dalam dict `camera_id -> CameraTracker` dengan kunci per kamera, lalu diberi kotak yang sudah dihasilkan YOLO.
3. **Urutan frame.** Ingest hanya mengantre satu tugas deteksi per kamera (`claim_detection_slot`), sehingga frame satu kamera diproses berurutan. Frame yang waktu tangkapnya tidak lebih baru dari frame terakhir yang dilacak dibuang dan dicatat sebagai `frames_stale`. Pengecekan dilakukan sebelum YOLO (hemat CPU), lalu diulang di dalam kunci.
4. **Reset.** Keadaan pelacak ada di memori worker, jadi hilang saat worker dinyalakan ulang. Kamera yang tidak mengirim frame selama `TRACK_RESET_SECONDS` (10 detik) mulai dari awal. Nomor ID tetap naik dan tidak dipakai ulang selama proses berjalan.
5. **Tampilan.** Setiap kotak kendaraan di `camera:live:<id>` mendapat `track_id`, dan nomornya digambar di stream MJPEG dashboard serta `scripts/tonton_tugu.py`. `track_id` tidak dikirim lewat SSE `event: detection`: dashboard menampilkan gambar yang kotaknya digambar backend, dan mengirim semua kotak beberapa kali per detik ke setiap browser membebani jaringan tanpa dipakai. SSE untuk kendaraan yang melintas garis (`event: crossing`) dibuat di tahap 3.
6. Orang dan sepeda tidak diberi ID. `stopped_vehicle` dan `people_on_road` belum diubah.

Pengaturan baru di `.env`: `TRACKING_ENABLED`, `TRACK_BUFFER_SECONDS`, `TRACK_RESET_SECONDS`, `TRACK_MAX_DISTANCE`, `TRACK_MAX_DISTANCE_NEW`. Test: `tests/test_tracking.py`.

**Cara mengukur.** Klip 40 detik dari 3 kamera (10 Desember, sekitar 13.50, siang) direkam lewat HLS pada 25 fps waktu video. Acuan dibuat dari YOLO26m@960 yang dilacak ByteTrack pada 25 fps; pada laju ini kotak bergeser sedikit antar-frame dan ID terlihat stabil saat diperiksa visual. "Kendaraan nyata" adalah track acuan yang terlihat minimal 1 detik, rata-rata conf minimal 0,5, dan tinggi kotak minimal 6% gambar, yaitu 115 kendaraan. Frame yang sama lalu dijarangkan ke laju lebih rendah dan dilacak ulang. Acuan ini berasal dari model, bukan label manual.

**Hasil 1: ID per kendaraan.** Dua ukuran: *dapat ID* (kendaraan nyata yang pernah mendapat ID) dan *utuh* (kendaraan nyata yang hanya mendapat satu ID sepanjang terlihat).

| Pelacak, model | 12,5 fps | 5 fps | 3,1 fps | 2,1 fps |
|---|---|---|---|---|
| ByteTrack, YOLO26m@960 | 98% / 80% | 61% / 43% | 56% / 37% | 50% / 34% |
| ByteTrack, YOLO26s@512 (setara EC2) | 83% / 51% | 50% / 29% | 51% / 25% | 38% / 21% |
| Jarak, YOLO26m@960 | | 100% / 51% | 99% / 53% | |
| Jarak, YOLO26s@512 | | 97% / 36% | 96% / 41% | |

Penyebab ByteTrack gagal: kamera Seribu Wajah dekat ke jalan, sehingga motor di latar depan bergeser kira-kira setengah lebar kotaknya setiap 0,1 detik. IoU kotak yang sama antara dua frame berjarak 0,2 detik sekitar 0. ByteTrack mencocokkan dengan IoU, dan track baru belum punya kecepatan, sehingga kendaraan dekat yang cepat tidak pernah terkonfirmasi. Variasi buffer 1-4 detik, match 0,9, atau kotak yang diperbesar sebelum dicocokkan (cara C-BIoU) tidak membantu.

Kelemahan pelacak jarak: ID lebih sering pecah, dan sesekali tertukar ke kendaraan tetangga. Contoh di kamera 1: YOLO26s sesaat kehilangan mobil biru, lalu ID-nya pindah ke mobil putih kecil di belakangnya. Gerbang jarak yang lebih sempit, batas perubahan ukuran yang lebih ketat, atau syarat jenis kendaraan sama tidak mengurangi kejadian ini secara berarti. Penyebab utamanya adalah kotak YOLO26s yang hilang-muncul dan berubah ukuran antar-frame.

**Hasil 2: hitungan garis sementara.** Yang menentukan validitas data adalah jumlah kendaraan yang melintas garis, bukan keutuhan ID. Sebagai uji awal, dipasang satu garis horizontal per kamera (kamera 1 di 45% tinggi gambar, kamera 2 dan 3 di 55%). Satu ID dihitung sekali saat titik bawah-tengahnya pindah sisi garis, tanpa hysteresis. Jumlah dari 3 kamera (acuan 71 kendaraan):

| Pelacak, model | 5 fps | 3 fps |
|---|---|---|
| Jarak, YOLO26m@960 | 76 (+7%) | 67 (-6%) |
| Jarak, YOLO26s@512 | 67 (-6%) | 59 (-17%) |
| ByteTrack, YOLO26m@960 | 31 (-56%) | 28 (-61%) |
| ByteTrack, YOLO26s@512 | 30 (-58%) | 24 (-66%) |

Catatan: selisih total bisa menyembunyikan kesalahan yang saling menutupi (lebih di satu kendaraan, kurang di kendaraan lain). Garis ini belum ditempatkan dengan cermat (kamera 2 hanya 4 lintasan), dan acuannya juga hasil model. Angka resmi baru didapat dari hitungan manual di tahap 2 dan 4.

**Kesimpulan sementara:**

1. Pelacak jarak dipakai. ByteTrack tidak cocok untuk laju deteksi produksi.
2. Pada 5 fps, selisih hitungan garis sekitar 6-7%. Pada 3 fps (EC2 sekarang) dengan YOLO26s, hitungan kurang sekitar 17%, jadi EC2 perlu mencapai 5 fps (misalnya YOLO hanya di pita sekitar garis).
3. Dengan `YOLO_CONFIDENCE=0,25`, kotak yang samar dibuang sebelum sampai ke pelacak. Menurunkan conf khusus untuk pelacak belum diuji.

**Usulan, belum dikerjakan:** `stopped_vehicle` dapat memakai `track_id` sebagai pengganti pencocokan IoU dengan kotak awal, dan `people_on_road` dapat memakai ID orang untuk syarat "bertahan di satu titik".

**Deteksi orang dimatikan sementara** (saran dosen: fokus ke kendaraan dulu). `YOLO_PERSON_CLASS` dikosongkan di `config.py`, sehingga `people_on_road` tidak berjalan dan YOLO hanya mendeteksi mobil, motor, bus, dan truk. Hitungan kendaraan tidak berubah (bagian 11). Untuk menyalakannya lagi, kembalikan `os.getenv("YOLO_PERSON_CLASS", "person")` di `config.py`.

## 17. Garis hitung IN/OUT, tahap 2 dari hitungan volume (2026-12-10, percobaan)

Setiap kamera kini bisa punya satu atau beberapa garis hitung di file zona (`ANOMALY_ZONES_FILE`, bawaan `backend/zones.json`):

    {"<id kamera>": {"areas": [...], "lines": [
        {"id": "ke_kota", "p1": [x, y], "p2": [x, y], "in_direction": "left"}]}}

Koordinat relatif 0..1. `in_direction` adalah sisi garis, dilihat dari `p1` ke `p2`, yang dituju kendaraan "IN" (`left` atau `right`). Arah sebaliknya dihitung "OUT". Garis digambar dengan `python scripts/atur_zona.py --kamera <id> --garis`: klik ujung awal, ujung akhir, lalu satu klik di sisi tujuan IN, kemudian ketik nama garis.

**Aturan hitung** (`pipeline/line_counter.py`). Satu kendaraan (satu `track_id`, bagian 16) dihitung pada satu garis bila:

1. titik acuannya, yaitu tengah bawah kotak (tempat roda menyentuh jalan, sama dengan zona), pindah ke sisi lain garis. Sisi ditentukan dari tanda perkalian silang;
2. langkah dari posisi terakhir di sisi lama ke posisi pertama di sisi baru memotong segmen garis itu sendiri, bukan lewat di luar ujungnya;
3. ia bertahan di sisi baru sekitar `LINE_HYSTERESIS_SECONDS` (0,35 detik). Waktu ini diubah ke jumlah frame dari laju kamera yang terukur: 2 frame pada 5 fps, 1 frame pada 3 fps. Kotak yang bergoyang tepat di atas garis tidak terhitung;
4. ia belum pernah dihitung di garis itu (sekali per `track_id` per garis).

Waktu lintasan adalah waktu frame pertama di sisi baru. Kategori adalah label yang paling sering dimiliki kendaraan itu sampai saat melintas (pikap kadang terbaca `car`, kadang `truck`), dan confidence adalah rata-ratanya. Kendaraan yang sudah dilupakan pelacak juga dilupakan di sini.

Mula-mula hysteresis dibuat dalam jumlah frame tetap. Pada klip uji, 2 frame bekerja baik di 5 fps, tetapi di 3 fps hitungan turun 22%, karena kendaraan cepat di tepi gambar sudah keluar sebelum 2 frame (0,67 detik) di sisi baru. Karena itu hysteresis diatur dalam detik.

**Tampilan.** Garis (magenta), panah ke sisi IN, dan jumlah IN/OUT per jenis kendaraan untuk setiap garis digambar di stream MJPEG dashboard, misalnya `kanan IN 29: 18 motor, 10 mobil, 1 bus`. Jumlah ini dihitung sejak worker menyala, dan ikut dikirim di event SSE `detection` sebagai `line_counts` (`{"<garis>": {"in": {"<jenis>": n}, "out": {...}}}`). Zona jalan kuning tidak lagi digambar di tampilan, karena hanya dipakai pengecekan anomali dan menutupi jalan yang ingin dilihat. Zonanya tetap ada di file zona dan tetap dipakai. Lintasan untuk sementara hanya dicatat di log worker. Penyimpanan ke basis data (`vehicle_crossings`) dibuat di tahap 3.

**Hasil uji** (klip 40 detik dari 3 kamera, bagian 16). Garis sementara: kamera 1 dua garis melintang di 50% tinggi gambar (satu per arah), kamera 2 satu garis melintang jalan bawah, kamera 3 satu garis tegak di depan tugu. Acuannya YOLO26m@960 yang dilacak pada 25 fps dengan aturan garis yang sama, sebanyak 82 lintasan. Setiap lintasan uji dicocokkan dengan lintasan acuan pada garis dan arah yang sama, dengan selisih waktu paling lama 1 detik.

| Pelacak, model | 5 fps | 3 fps |
|---|---|---|
| Jarak, YOLO26s@512 (setara EC2) | 84 (+2%), tertangkap 75 (91%), salah 9 | 84 (+2%), tertangkap 72 (88%), salah 12 |
| Jarak, YOLO26m@960 | 88 (+7%), tertangkap 82 (100%), salah 6 | 87 (+6%), tertangkap 82 (100%), salah 5 |
| ByteTrack, YOLO26s@512 | 30 (-63%), tertangkap 30 (37%), salah 0 | 26 (-68%), tertangkap 26 (32%), salah 0 |

"Salah" adalah lintasan yang tidak ada di acuan. Sebagian bisa jadi benar, karena acuan sendiri (ByteTrack) melewatkan beberapa kendaraan. Dengan YOLO26s, total hitungan hanya berbeda 2%, tetapi sekitar 10% lintasan terlewat dan sekitar 10% lainnya berlebih. Kesalahan yang saling menutupi seperti ini hanya terlihat bila lintasan dicocokkan satu per satu, sehingga validasi tahap 4 harus mencatat per kendaraan, bukan hanya total.

Batasan:

1. Acuan masih hasil model. Angka resmi didapat dari hitungan manual pada video dengan garis yang sama (tahap 4).
2. Posisi garis di atas hanya untuk uji. Posisi final per kamera diputuskan bersama dosen.
3. Kamera Seribu Wajah adalah PTZ. Bila kamera berputar atau zoom, garis tidak lagi berada di tempat yang sama di jalan, dan hitungan salah sampai garis digambar ulang. Kamera 3 sudah pernah berubah sudut (acara HMI, Desember 2026). Pendeteksi perubahan sudut kamera belum dibuat.
4. Jumlah IN/OUT di tampilan kembali ke nol saat worker dinyalakan ulang. Ini baru diperbaiki setelah lintasan disimpan ke basis data (tahap 3).

## 18. Fine-tuning YOLO26s dengan dataset Roboflow (2026-12-17, percobaan)

YOLO26s bawaan (COCO, model EC2) melewatkan sebagian besar motor di malam hari dan sering melabeli motor berlampu sebagai `car`. Hitungan manual untuk validasi (tahap 4) diperkirakan 1,5–2 jam untuk 6 garis, jadi model lebih dulu dilatih ulang dengan dataset publik. Fine-tuning ini menyimpang dari proposal (model COCO tanpa pelatihan ulang), sehingga perlu persetujuan dosen sebelum dipakai di server.

**Data.** Lima dataset Roboflow (format YOLO26) digabung menjadi 4 kelas, yaitu `car`, `motorcycle`, `bus`, `truck`:

| Dataset | Gambar | Catatan |
|---|---|---|
| Bandung Buah Batu CCTV Traffic v5 | 884 | CCTV Indonesia, siang dan malam |
| Deteksi Kendaraan Indonesia v4 (Itenas) | 504 | |
| Night 7 v1 | 1.702 | malam |
| night traffic v2 | 61 | malam |
| vehicle detection from cctv -night- v4 (Thammasat) | 444 | malam, truk dari dekat |

- Label lokal dipetakan ke kelas kita, misalnya Mobil/van/angkot/ambulans menjadi `car`, Motor/motorbike menjadi `motorcycle`, Bis menjadi `bus`, dan Truk/pickup/heavy vehicle menjadi `truck`.
- Label pejalan kaki, sepeda, lampu lalu lintas, dan trem dibuang.
- 36 gambar Bandung dengan kotak "bunch of motorcycle" (satu kotak untuk banyak motor) dikeluarkan.
- Hasilnya: latih 3.011 gambar, validasi 316, uji 232. Jumlah objek di data latih: car 5.668, motorcycle 7.656, bus 150, truck 547.
- Tidak ada gambar Seribu Wajah di data latih.

**Pelatihan** di RTX 3050 laptop, Ultralytics 8.4.191, mulai dari `yolo26s.pt` COCO, imgsz 640, batch 8. Skripnya ada di `deteksi_kendaraan\fine_tuning` milik tim AI, di luar repo: `gabung_roboflow.py`, `latih_lokal.py`, `bandingkan_seribuwajah.py`.

1. **Semua lapisan dilatih** (60 epoch, AdamW otomatis lr 0,00125). Model ini melewatkan mobil yang jelas terlihat di Tugu Adipura, padahal model COCO menemukannya. Hitungan garis Tugu sisi_kanan turun dari 92 ke 52. Kemampuan COCO hilang sebagian, karena data latihnya jauh lebih kecil dan tidak punya sudut kamera seperti Tugu.
2. **Backbone dibekukan** (`freeze=10`, AdamW lr0 0,0005). Pelatihan berhenti sendiri di epoch 31, dan bobot terbaik ada di epoch 21. Model inilah kandidatnya: `yolo26s_roboflow_freeze.pt` (sha256 `b84f93dc5149273a...`).

**mAP@0,5 pada bagian uji gabungan** (232 gambar, imgsz 512):

| Model | Total | car | motorcycle | bus | truck |
|---|---|---|---|---|---|
| YOLO26s COCO (EC2 sekarang) | 0,379 | 0,67 | 0,15 | 0,23 | 0,47 |
| YOLO26m COCO | 0,395 | 0,67 | 0,15 | 0,24 | 0,52 |
| Fine-tune semua lapisan | 0,681 | 0,88 | 0,81 | 0,64 | 0,40 |
| **Fine-tune backbone dibekukan** | **0,729** | 0,89 | 0,79 | 0,64 | 0,61 |

Hanya model yang dibekukan yang memenuhi AI-01 (minimal 0,70). Sebagian kenaikan motor bisa berasal dari model yang belajar cara pelabelan dataset ini, misalnya kotak motor ikut mencakup pengendara. Karena itu model juga diuji pada data Seribu Wajah.

**Data Seribu Wajah yang tidak dilatih** (141 frame malam dan 3 video malam 5 menit pada 16 Desember 2026, imgsz 512, conf 0,25, pelacak jarak, garis bagian 17):

| | COCO | Fine-tune dibekukan |
|---|---|---|
| Kotak di 141 frame | motor 36, mobil 406, bus 4, truk 6 | motor 228, mobil 272, truk 3 |
| Kamera 1, garis kiri | 63 (6 motor) | 110 (64 motor) |
| Kamera 1, garis kanan | 96 (10 motor) | 159 (67 motor) |
| Kamera 2, masuk_unila | 25 (19 motor) | 58 (53 motor) |
| Kamera 2, keluar_unila | 21 (12 motor) | 28 (21 motor) |
| Kamera 3, sisi_kanan | 92 (0 motor) | 96 (45 motor) |
| Kamera 3, sisi_kiri | 29 (2 motor) | 49 (33 motor) |

Pemeriksaan visual pada frame dengan motor terbanyak:

- Model COCO memberi kotak `car` pada banyak motor di kamera 1. Di Tugu, ia hampir tidak melihat motor, sedangkan model dibekukan menemukan 5–8 motor nyata per frame.
- YOLO26m@960, yang sebelumnya menjadi acuan, juga melewatkan sebagian besar motor di Tugu (5 motor dari 123 lintasan). Jadi acuan itu tidak bisa dipakai untuk menilai motor.
- Model dibekukan kembali mendeteksi mobil di Tugu seperti model COCO.

Kesalahan yang masih terlihat:

1. Satu motor kadang mendapat dua kotak (pengendara dan motor), sehingga bisa terhitung dua kali.
2. Sesekali mobil terlabeli `motorcycle`.
3. Mobil gelap tanpa lampu di Tugu kadang terlewat. Model COCO juga melewatkannya.

**OpenVINO.** Model diekspor ke `models/yolo26s_freeze_512_openvino_model` (imgsz 512 statis, FP32, `.bin` sha256 `a40ad729e2ac6f36...`). Backend memuatnya tanpa perubahan kode, karena `resolve_class_ids` mencari kelas berdasarkan nama.

Kecepatan di CPU laptop i5-12450HX lewat `VehicleDetector`, pada 141 frame 1280 px:

| Model | Kecepatan |
|---|---|
| YOLO26s COCO PyTorch | 48,9 ms/gambar |
| Fine-tune dibekukan, PyTorch | 49,7 ms/gambar |
| Fine-tune dibekukan, OpenVINO | 50,4 ms/gambar |

Beban di EC2 diperkirakan sama dengan model sekarang. Hasil OpenVINO dan PyTorch sama untuk 81,5% kotak (kelas sama, IoU ≥ 0,5). Sisanya berbeda karena OpenVINO statis memakai masukan 512×512, sedangkan PyTorch memakai 512×288 tanpa padding. Hal yang sama juga berlaku untuk model COCO OpenVINO yang sekarang dipakai di EC2.

Batasan:

1. Belum ada hitungan manusia di kamera kita, sehingga akurasi hitungan belum bisa diklaim. Yang terukur baru mAP pada data Roboflow dan perbandingan visual.
2. Model hanya punya 4 kelas tanpa `person`, sehingga indikasi orang di badan jalan (bagian 11) tidak bisa dipakai dengan model ini. Bila `YOLO_PERSON_CLASS` diisi, worker hanya menulis peringatan.
3. Data bus sedikit (150 objek latih), dan siang hari belum diuji.
4. Pemasangan di EC2 menunggu persetujuan dosen. Caranya: salin folder model ke `backend/models/` di server, ubah `YOLO_MODEL_PATH`, lalu buat ulang container worker.
5. Pada siang hari (21 Desember), model ini sekali memberi kotak `motorcycle` (conf 0,28) yang menutupi 52% gambar Tugu, mencakup langit dan gedung. Penyebabnya data latih: 430 dari 606 kotak dataset Itenas adalah foto kendaraan dari dekat yang lebih dari 30% luas gambar. Karena itu ditambahkan `YOLO_MAX_BOX_AREA` (bawaan 0,40): kotak kendaraan yang lebih luas dari 40% gambar dibuang. Kendaraan asli di ketiga kamera paling luas 21% (bus dekat di kamera 1). Perbaikan dari akarnya adalah melatih ulang tanpa gambar jarak dekat itu, sekalian dengan gambar Seribu Wajah siang.

## 19. Validasi dengan hitungan manusia dan model akhir (2026-12-22, tahap 4 dan 5)

**Model akhir** `backend/models/yolo26s_akhir.pt`: YOLO26s, 25 epoch, 10 lapisan awal dibekukan, imgsz latih 640, dipakai pada 512. Data latihnya gabungan Roboflow (bagian 18) dan 820 frame Seribu Wajah siang dan malam. Label frame Seribu Wajah dibuat otomatis oleh YOLO26m@1280 dan model beku bagian 18, bukan oleh manusia. Percobaan antara (`freeze_v2`) ditolak karena tidak lebih baik.

**Hitungan garis.** Enam video (3 kamera, siang 22 Desember dan malam 16 Desember), satu garis per kamera, dibandingkan dengan hitungan manual: 314 kendaraan siang dan 197 malam. Lintasan dicocokkan satu per satu (arah sama, selisih waktu paling lama 1,5 detik). Persentase adalah kendaraan manual yang ditemukan sistem.

| Model @512 | Siang 5 fps | Malam 5 fps | Siang 3 fps | Malam 3 fps |
|---|---|---|---|---|
| YOLO26s COCO | 88% | 57% | 82% | 54% |
| Beku (bagian 18) | 97% | 94% | 91% | 84% |
| **Akhir** | **97%** | **95%** | **88%** | **90%** |

Hitungan manual awal dibuat dengan bantuan saran dari model beku, sehingga kendaraan yang tidak dilihat model itu ikut terlewat dan skornya terlalu tinggi (96–100%). Semua lintasan tanpa pasangan dari semua model lalu diperiksa lewat gambar. Hasilnya 19 kendaraan ditambahkan dan 1 arah dibetulkan. Angka di tabel memakai hitungan yang sudah dilengkapi.

**Gambar uji.** 99 gambar (50 siang, 49 malam) dengan label yang dikoreksi manusia, AP50:

| Model @512 | Mobil siang | Mobil malam | Motor siang | Motor malam | mAP50 siang | mAP50 malam |
|---|---|---|---|---|---|---|
| YOLO26s COCO | 0,70 | 0,48 | 0,39 | 0,19 | 0,47 | 0,42 |
| Beku (bagian 18) | 0,55 | 0,45 | 0,34 | 0,30 | 0,33 | 0,19 |
| **Akhir** | **0,83** | **0,69** | **0,59** | **0,47** | 0,44 | 0,29 |

Batasan:

1. Target mAP50 0,70 untuk 4 kelas belum tercapai oleh model mana pun. Bus hanya punya 1 contoh dan truk 4–10 contoh, jadi nilainya tidak bisa dipercaya, tetapi menarik rata-rata turun.
2. Skor mobil model akhir mungkin terlalu tinggi: YOLO26m membuat label latih sekaligus label awal gambar uji, dan gambar uji siang berasal dari sore yang sama dengan frame latih (selisih minimal 60 detik).
3. Kamera 1 malam kelebihan 15 hitungan pada 5 fps, sebagian besar pantulan lampu belakang di jalan basah yang dihitung sebagai motor kedua.
4. Angka 3 fps diukur di laptop dari rekaman, bukan di EC2.

**Garis baru.** Kamera 2 mendapat `masuk_unila_2` (jalan masuk kedua ke Unila). Di kamera 3, `sisi_kanan` dipendekkan dan `kanan_jauh` ditambahkan untuk jalan di balik pembatas oranye. Kendaraan di `kanan_jauh` terlalu kecil pada imgsz 512, sehingga banyak yang terlewat. Memotong bagian gambar itu dan mendeteksinya terpisah menemukan jauh lebih banyak (26 banding 5 deteksi pada 30 frame), tetapi belum dibuat.

## 20. Volume kendaraan di basis data, tahap 3 (2026-12-22)

`detections` dan `hourly_stats` berisi kendaraan yang terlihat per frame, yaitu kepadatan. Volume kini disimpan terpisah dari lintasan garis (bagian 17), dalam dua tabel baru (migrasi `0005`, tabel lama tidak diubah):

- `vehicle_crossings`: satu baris per kendaraan per garis (kamera, garis, `track_id`, arah, jenis, confidence, waktu).
- `traffic_counts`: jumlah per 15 menit untuk setiap kamera, garis, arah, dan jenis. Tabel ini ditambah dalam transaksi yang sama dengan `vehicle_crossings`, jadi keduanya selalu cocok dan tidak perlu tugas terjadwal.

**Gabungan garis.** Garis di file zona boleh punya `"group"`, misalnya `"group": "Masuk Unila"` pada `masuk_unila` dan `masuk_unila_2`. Statistik menjumlahkannya dengan nama itu. Garis tanpa `group` tidak dijumlahkan, karena satu kendaraan bisa melewati dua garis (kedua sisi Tugu) dan akan terhitung dua kali. Di basis data, garis tetap disimpan sendiri-sendiri.

**API.** `GET /api/cameras/<id>/stats/volume?from=&to=` memberi jumlah per jam, garis, dan arah, dirinci per jenis. Halaman kamera di dashboard menampilkannya sebagai tabel dan grafik 24 jam. Grafik lama diberi nama "Kepadatan" supaya tidak tertukar dengan volume.

**Panel di video** kini menampilkan hitungan hari ini (mulai 00.00 WIB). Angkanya dibaca kembali dari basis data saat worker dinyalakan ulang, sehingga batasan nomor 4 di bagian 17 sudah teratasi.

**Uji.** Deteksi 6 video validasi dilewatkan ke fungsi worker dan basis data tes: isi kedua tabel dan panel sama persis pada keenam video.

Batasan: bila basis data mati, lintasan pada saat itu hanya tercatat di log dan tidak disimpan ulang.
