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
   - **Blok Dasar (Underbase)** siluet solid penuh untuk dasar tinta putih sablon, lengkap dengan pengaturan posisi urutan (#1 atau terakhir) dan choke vektor.
4. **Download PDF Vektor 1 Halaman**
   - Semua hasil pecah warna disusun **berderet ke kanan dalam 1 halaman** dengan jarak tepat **1 cm** antar gambar (bisa disesuaikan).
   - User dapat memilih isi PDF: **Berwarna**, **Hitam-Putih (Film)**, atau **Keduanya**.
   - Format **vektor murni** (bukan raster/PNG) sehingga warna tiap objek masih bisa diubah di **CorelDRAW / Adobe Illustrator**.

## Setup Supabase (Opsional — untuk Mode Cloud)

Tanpa `.env.local`, aplikasi otomatis berjalan dalam **Mode Demo Lokal** (menggunakan IndexedDB browser + 4 contoh SVG bawaan) agar bisa langsung diuji.

Untuk menghubungkan ke Supabase:

1. Buat project baru di [Supabase](https://supabase.com).
2. Buka **SQL Editor**, salin & jalankan seluruh isi file [`supabase/schema.sql`](./supabase/schema.sql).
3. Buka **Authentication → Providers → Email**:
   - Buat 1 akun admin untuk Anda sendiri di tab **Users**.
   - Matikan **Allow new users to sign up** agar tidak ada orang lain yang bisa mendaftar & mengupload/menghapus SVG.
4. Salin `.env.example` menjadi `.env.local` lalu isi:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```
5. Jalankan ulang `npm run dev`.

## Menjalankan Lokal

```bash
npm install
npm run dev
```
