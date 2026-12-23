# PecahWarna Sablon

Aplikasi web pecah warna solid (*spot color*) khusus desain **vektor SVG hasil trace** untuk kebutuhan sablon manual.

## Fitur Utama

1. **Galeri Desain SVG (Supabase)**
   - Admin mengupload file SVG hasil *trace* (ditampilkan otomatis sebagai thumbnail lengkap dengan jumlah warna & palet).
   - **Hanya Admin** yang dapat mengupload dan menghapus file SVG (via Supabase Auth & RLS).
   - Hasil pecah warna **tidak disimpan** ke database — semua pemrosesan berjalan cepat langsung di browser.
2. **Atur Ukuran & Cross / Tanda Panah Registrasi**
   - Input ukuran cetak dalam **cm** dengan kunci rasio aspek dan preset ukuran cepat.
   - Pilihan bentuk cross: **Crosshair**, **Plus (+)**, **Panah**, **T-Mark**, dan **Target**.
   - Pilihan posisi: **Kiri & Kanan**, **Atas & Bawah**, **4 Sisi**, atau **Custom** (klik kanvas untuk tambah, drag & drop untuk menggeser titik cross).
3. **Review Pecah Warna, Gabung Warna & Blok Dasar (Underbase)**
   - Menampilkan **Bagian Berwarna** dan **Hitam-Putih (Film Afdruk K=100%)** berdampingan lengkap dengan cross & nama warna Indonesia otomatis (bisa diedit manual).
   - **Gabung Warna** (pilih manual beberapa warna, atau **Gabung Otomatis Warna Mirip** dengan slider toleransi).
   - **Blok Dasar (Underbase)** dapat dibuat dari gabungan semua warna yang terlihat, mempertahankan lubang pada bentuk, dan ditambahkan sebagai layer putih tersendiri. Posisi layer dapat diubah dengan drag & drop; kontur negatif dapat digunakan sebagai choke vektor.
4. **Download PDF Vektor 1 Halaman**
   - Semua hasil pecah warna disusun **berderet ke kanan dalam 1 halaman** dengan jarak tepat **1 cm** antar gambar (bisa disesuaikan).
   - User dapat memilih isi PDF: **Berwarna**, **Hitam-Putih (Film)**, atau **Keduanya**.
   - Format **vektor murni** (bukan raster/PNG) sehingga warna tiap objek masih bisa diubah di **CorelDRAW / Adobe Illustrator**.

## Setup Supabase (untuk Mode Cloud)

Tanpa `.env.local`, aplikasi otomatis berjalan dalam **Mode Demo Lokal** (menggunakan IndexedDB browser + 4 contoh SVG bawaan) agar bisa langsung diuji.

Untuk menghubungkan ke Supabase:

1. Gunakan project Supabase Anda di [Dashboard](https://supabase.com/dashboard).
2. Sebelum menjalankan [`supabase/schema.sql`](./supabase/schema.sql) lewat **SQL Editor**, ganti setiap `GANTI_DENGAN_EMAIL_ADMIN` dengan email akun admin Supabase Anda. Script membuat tabel dan bucket, serta membatasi operasi upload/hapus ke email tersebut.
3. Buka **Authentication → Users** dan undang atau buat akun admin dengan email yang sama. Email tersebut harus terverifikasi untuk login.
4. Di pengaturan **Authentication → Sign In / Providers → Email**, matikan pendaftaran publik setelah akun admin dibuat. Aturan RLS tetap membatasi penulisan hanya ke email admin meskipun pengaturan ini berubah.
5. Salin `.env.example` menjadi `.env.local` lalu isi:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   VITE_ADMIN_EMAIL=admin@contoh.com
   ```
   Publishable key aman digunakan di browser jika RLS sudah aktif; jangan gunakan secret/service-role key di aplikasi frontend.
6. Untuk GitHub Pages, tambahkan variabel yang sama sebagai repository Actions secrets agar build production terhubung ke Supabase.
7. Jalankan ulang `npm run dev`.

## Menjalankan Lokal

```bash
npm install
npm run dev
```
