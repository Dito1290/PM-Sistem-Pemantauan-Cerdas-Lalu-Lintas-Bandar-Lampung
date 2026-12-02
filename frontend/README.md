# Frontend CitySight

Landing page, halaman masuk, dan dasbor pemantauan untuk Diskominfo Kota Bandar Lampung.
Vite + React + TypeScript + Tailwind CSS 4.

## Menjalankan

```bash
npm install
npm run dev        # http://localhost:5173, butuh backend di http://127.0.0.1:5000
npm run dev:demo   # tanpa backend: data dibuat di browser
npm run build      # typecheck + build produksi ke dist/
```

`npm run dev` meneruskan semua permintaan `/api` ke backend lewat proxy Vite (`vite.config.ts`).
Port 5173 sesuai `FRONTEND_ORIGINS` di `backend/.env.example`. Akun dibuat dari backend:

```bash
flask --app wsgi users create --username admin --email admin@example.org --role admin
```

### Mode demo

`npm run dev:demo` menjawab semua panggilan API di browser (`src/lib/api/demoApi.ts`), termasuk siaran
langsung. Gunanya untuk mencoba tampilan tanpa Postgres, Redis, dan detektor. Selama mode ini aktif,
setiap layar dasbor menampilkan keterangan "Mode demo". Kode demo tidak ikut ke build produksi.

Akun demo: `admin` atau `operator`, kata sandi `citysight`.

## Halaman

| Alamat | Isi | Akses |
|---|---|---|
| `/` | Landing page | Semua |
| `/masuk` | Form masuk (`POST /api/auth/login`) | Semua |
| `/dasbor` | Ringkasan: peta, total kendaraan, tiap kamera | Admin, operator |
| `/dasbor/kamera/:id` | Angka langsung, grafik 24 jam dan 7 hari, frame terbaru | Admin, operator |
| `/dasbor/kelola` | Tambah, ubah, aktif/nonaktif, hapus kamera | Admin |

Angka langsung datang dari `GET /api/stream/detections` (Server-Sent Events) dan diperbarui di layar
sekali per detik. Semua hitungan kendaraan adalah hitungan per frame, bukan jumlah kendaraan unik.

## Struktur

```
src/
  lib/api/          tipe sesuai JSON backend, client fetch, endpoint, mode demo
  lib/format.ts     format angka dan waktu WIB
  features/
    landing/        landing page (tahap 1)
    auth/           sesi, AuthProvider, guard rute, halaman masuk
    dashboard/      layout, koneksi live, ringkasan, detail kamera, kelola kamera
  components/       komponen bersama: Siger, peta, grafik, field, dialog, animasi
  styles/index.css  token warna dan tipografi, kelas komponen
```

Sesi disimpan di `sessionStorage`: tetap ada saat halaman dimuat ulang, hilang saat tab ditutup.
Token kedaluwarsa setelah `JWT_ACCESS_TOKEN_EXPIRES_MINUTES` (60 menit) dan pengguna diarahkan ke
halaman masuk.

## Data contoh yang perlu dicek

- `src/features/landing/data/cameras.ts`: titik SD 2 Rajabasa masih perkiraan; angka di landing
  adalah contoh.
- Nama produk "CitySight" diambil dari nama paket backend.
