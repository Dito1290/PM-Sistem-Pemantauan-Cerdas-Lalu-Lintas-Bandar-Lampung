# Script Presentasi: Laporan Perkembangan Project
## Sistem Pemantauan Cerdas Lalu Lintas Bandar Lampung (CitySight)

Project Meeting, Kamis 3 Desember 2026
Perkiraan durasi: 8–10 menit (± 1,5–2 menit per slide), lalu tanya jawab.

> Catatan: teks dalam [kurung siku] adalah arahan untuk pembicara, tidak dibacakan.

---

## SLIDE 1: Cover (± 1 menit)

Selamat pagi/siang, Bapak/Ibu dan rekan-rekan semua.

Hari ini kami akan menyampaikan laporan perkembangan project **Sistem Pemantauan Cerdas Lalu Lintas Bandar Lampung**, yang kami beri nama **CitySight**.

Singkatnya, CitySight membaca CCTV publik Kota Bandar Lampung, lalu memakai model deep learning **YOLO** untuk menghitung kendaraan secara otomatis (mobil, motor, bus, dan truk) serta memberi indikasi kejadian tidak wajar di jalan.

[Tunjuk gambar di kanan]
Gambar di sebelah kanan ini bukan ilustrasi. Ini adalah tangkapan **asli dari server kami** pagi/siang ini pukul 12.42 WIB, dari kamera Depan SD 2 Rajabasa. Kotak-kotak berwarna adalah kendaraan dan orang yang dideteksi model, dan area kuning adalah zona jalan yang kami pantau.

Project ini dikerjakan oleh Arko Fernanda Wibawa, Dito Gilang Permadi, Adira Nur Wahid, dan tim. Kami mulai dengan capaian yang sudah berhasil dikerjakan.

---

## SLIDE 2: Capaian Project (± 2 menit)

Sampai hari ini, beberapa angka utama yang sudah kami capai:

- **3 kamera CCTV** sudah terpantau secara live: Depan SD 2 Rajabasa, Underpass Unila, dan Tugu Adipura.
- Backend sudah menyediakan **21 endpoint API**.
- Database terdiri dari **5 tabel** utama.
- Sistem sudah mengenali **4 jenis indikasi anomali**.
- Dan kami sudah menulis **178 test case otomatis** untuk backend.

[Tunjuk daftar capaian di kiri]
Secara fitur, delapan bagian berikut sudah selesai:

1. **Backend & API**, untuk data kamera, hasil deteksi, statistik, dan data realtime.
2. **Autentikasi**: login dengan peran admin dan operator, termasuk pembatasan percobaan login.
3. **Basis data PostgreSQL** dengan statistik per jam.
4. **AI deteksi kendaraan** memakai YOLO26m untuk mobil, motor, bus, dan truk.
5. **Pengambilan gambar CCTV** dari Seribu Wajah, sekarang lewat metode HLS/FFmpeg yang jauh lebih ringan dibanding cara sebelumnya.
6. **Website publik dengan peta kamera**.
7. **Dasbor operator**: ringkasan, ruang kendali, grafik, dan unduh laporan CSV.
8. **Deploy online** di VPS memakai Docker.

[Tunjuk screenshot di kanan]
Website-nya sudah bisa diakses di alamat **54.206.137.22**. Tadi siang kami cek, database dan Redis dalam kondisi normal dan ketiga kamera terus mengirim data deteksi terbaru.

---

## SLIDE 3: Progres Pengembangan per Komponen (± 2 menit)

Slide ini menunjukkan posisi setiap komponen. Kami sengaja **tidak memakai persentase**, karena belum ada dasar ukur yang objektif. Kami memakai tiga status: Selesai, Dalam Pengembangan, dan Belum Dikerjakan.

- **Backend: selesai.** REST API, login, data realtime, live view, dan notifikasi Telegram sudah berjalan.
- **Frontend/Dasbor: selesai untuk tahap pertama.** Yang masih kurang adalah panel untuk menampilkan anomali.
- **Aplikasi mobile: belum dikerjakan** dalam bentuk aplikasi Android/iOS. Namun website kami sudah berbentuk PWA, sehingga bisa dipasang dan dibuka di HP.
- **Database: selesai.** Data disimpan satu baris per kamera per menit, lalu diringkas per jam.
- **AI/Machine Learning: dalam pengembangan.** Model sudah aktif di 3 kamera, tetapi masih memakai bobot umum (COCO). Fine-tuning dan uji akurasi formal belum dilakukan.
- **Integrasi sistem: dalam pengembangan.** Seluruh sistem sudah online, tetapi anomali belum ditampilkan di dasbor.

[Tunjuk diagram arsitektur di bawah]
Alur datanya seperti ini: gambar dari **CCTV Seribu Wajah** diambil oleh layanan **Ingest**, masuk ke antrean **Redis**, lalu diproses **Worker YOLO**. Hasilnya disimpan di **PostgreSQL**, disajikan oleh **Flask API**, dan ditampilkan di **website React**. Peringatan juga dikirim ke Telegram beserta fotonya.

Intinya, **alur ini sudah berjalan dari ujung ke ujung.**

---

## SLIDE 4: Kendala & Pekerjaan yang Masih Berlangsung (± 2 menit)

Kami juga ingin menyampaikan kendala secara terbuka. Semua kendala di sebelah kiri benar-benar kami temui dan sudah kami catat di dokumentasi project.

1. **Akses CCTV.** Permintaan langsung ke stream CCTV ditolak server. Saat ini kami memakai pemutar publik yang memang terbuka untuk umum. Untuk pemakaian jangka panjang, kami tetap perlu **izin resmi dari Diskominfo**.
2. **Biaya komputasi.** Server dengan GPU sekitar **Rp6–9 juta per bulan**. Tanpa GPU, model yang kami pakai hanya mampu sekitar **2 gambar per detik**, jadi kami sedang mencari keseimbangan antara biaya dan akurasi.
3. **Akurasi deteksi motor.** Pada uji awal, sekitar **69% motor** berhasil tertangkap. Motor yang bergerombol, kecil di kejauhan, atau tertutup mobil masih sering terlewat. Kondisi malam hari juga belum kami ukur.
4. **Peringatan palsu.** Contohnya penjemput sekolah, pejalan kaki, dan motor yang parkir di tepi jalan. Selain itu, kamera bisa berputar atau zoom, sehingga zona jalan yang kami gambar bisa bergeser.

[Tunjuk panel kanan]
Pekerjaan yang sedang berjalan:
- Dua jenis anomali baru, yaitu kendaraan berhenti dan orang di badan jalan, masih berstatus **percobaan**.
- **Panel anomali dan tombol konfirmasi operator** di dasbor. API-nya sudah siap, tinggal dihubungkan ke tampilan.
- **Optimasi server tanpa GPU.**
- **Finalisasi panduan deploy dan rollback.**
- Menjalankan ulang **test otomatis** di lingkungan database yang lengkap.

---

## SLIDE 5: Target & Rencana Selanjutnya (± 1,5–2 menit)

Berdasarkan hasil audit, prioritas kami berikutnya adalah:

1. **Menampilkan anomali di dasbor**, lengkap dengan foto dan tombol konfirmasi benar/salah oleh operator.
2. **Fine-tuning model YOLO** dengan gambar dari CCTV Bandar Lampung sendiri yang sudah diberi label, untuk siang dan malam hari.
3. **Uji akurasi AI-01**, untuk mengukur akurasi deteksi serta ketepatan peringatan dari hasil konfirmasi operator.

Tiga poin ini adalah prioritas utama kami. Setelah itu:

4. **Mengurangi peringatan palsu**, termasuk mendeteksi saat sudut kamera berubah.
5. **Kesiapan produksi**: domain dan HTTPS, uji berjalan 24 jam penuh di VPS, dan rencana rollback yang sudah teruji.
6. **Mengurus izin resmi** akses stream CCTV ke Diskominfo.

[Tunjuk kotak kesimpulan]
Sebagai kesimpulan: **alur inti dari CCTV, AI, database, sampai dasbor sudah berjalan end-to-end dan online untuk 3 kamera.** Fokus kami selanjutnya adalah meningkatkan akurasi model, menampilkan anomali di dasbor, dan menyiapkan sistem untuk produksi.

Demikian laporan perkembangan dari kami. Terima kasih, dan kami persilakan jika ada pertanyaan atau masukan.

---

## Cadangan: Antisipasi Pertanyaan

**"Berapa persen progres project-nya?"**
Kami belum memberi persentase karena belum ada daftar tugas resmi sebagai dasar hitungannya. Yang bisa kami pastikan, alur utama sudah berjalan dan online. Bagian yang belum selesai ada di slide 4 dan 5.

**"Seberapa akurat deteksinya?"**
Uji awal pada motor sekitar 69% tertangkap, dan sekitar 93% deteksi motornya benar. Ini masih perkiraan awal, bukan uji akurasi formal. Uji formal (AI-01) dilakukan setelah fine-tuning.

**"Kenapa tidak memakai model sesuai proposal (YOLO nano, confidence 0,70)?"**
Dengan pengaturan itu hampir tidak ada motor yang terdeteksi di CCTV Bandar Lampung. Karena itu kami memakai YOLO26m dengan confidence 0,25. Perubahan ini masih perlu persetujuan dosen.

**"Apakah video CCTV disimpan?"**
Tidak. Gambar hanya singgah beberapa detik untuk dibaca model. Yang disimpan ke database hanya jumlah kendaraan per jenis beserta waktunya.

**"Data di dasbor itu asli?"**
Data di website live itu asli. Screenshot ruang kendali di slide 5 diambil dari mode demo, sehingga angkanya simulasi, dan sudah diberi keterangan di slide.

**"Kapan aplikasi mobile dibuat?"**
Saat ini website sudah PWA dan bisa dipasang di HP. Aplikasi native belum masuk prioritas terdekat.
