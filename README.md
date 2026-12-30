# PecahWarna Sablon

Aplikasi web pecah warna solid (*spot color*) khusus desain **vektor SVG hasil trace** untuk kebutuhan sablon manual.

## Fitur Utama

1. **Galeri Desain SVG (Supabase)**
   - Admin mengupload file SVG hasil *trace* (ditampilkan otomatis sebagai thumbnail lengkap dengan jumlah warna & palet).
   - **Hanya Admin** yang dapat mengupload dan menghapus file SVG (via Supabase Auth & RLS).
   - Setiap desain dapat diunduh sebagai SVG master berukuran lebar **6 cm** dengan rasio aspek tetap.
   - Hasil pecah warna **tidak disimpan** ke database — semua pemrosesan berjalan cepat langsung di browser.
2. **Pecah SVG Langsung (tanpa menyimpan)**
   - User dapat memilih satu file SVG dari galeri untuk langsung masuk ke pengaturan ukuran dan cross, review pecah warna, lalu ekspor PDF.
   - File sumber dan hasil proses hanya berada sementara di memori browser; alur ini tidak mengunggah file ke Supabase atau menyimpannya ke galeri maupun IndexedDB.
   - Pengguna dapat memilih satu atau beberapa objek SVG di pratinjau untuk memindahkannya ke warna lain atau menghapusnya.
   - Pemrosesan langsung memakai area `viewBox` SVG; bentuk/path yang sudah tergabung di satu path hanya dapat diedit sebagai satu objek.
   - Siluet BLOK otomatis dilewati pada SVG kompleks agar browser tetap responsif. Jika objek dihapus, BLOK otomatis yang ada ikut dilepas agar tidak menyisakan bentuk yang sudah tidak sesuai.
3. **Atur Ukuran & Cross / Tanda Panah Registrasi**
   - Input ukuran cetak dalam **cm** dengan kunci rasio aspek dan preset ukuran cepat.
   - Pilihan bentuk cross: **Crosshair**, **Plus (+)**, **Panah**, **T-Mark**, dan **Target**.
   - Pilihan posisi: **Kiri & Kanan**, **Atas & Bawah**, **4 Sisi**, atau **Custom** (klik kanvas untuk tambah, drag & drop untuk menggeser titik cross).
4. **Review Pecah Warna, Gabung Warna & Blok Dasar (Underbase)**
   - Menampilkan **Bagian Berwarna** dan **Hitam-Putih (Film Afdruk K=100%)** berdampingan lengkap dengan cross & nama warna Indonesia otomatis (bisa diedit manual).
   - **Gabung Warna** (pilih manual beberapa warna, atau **Gabung Otomatis Warna Mirip** dengan slider toleransi).
   - **Blok Dasar (Underbase)** siluet solid penuh untuk dasar tinta putih sablon, lengkap dengan pengaturan posisi urutan (#1 atau terakhir) dan choke vektor.
5. **Download PDF Vektor 1 Halaman**
   - Desain **warna asli** disertakan di kolom kiri, lengkap dengan cross tanpa bingkai putus-putus; hasil pecah warna disusun di sebelah kanannya.
   - Jarak default antara warna asli dan hasil pecah pertama adalah **2 cm**. Jarak antarhasil pecah default **1 cm** dan bisa disesuaikan.
   - User dapat memilih **Hitam-Putih (Film)** atau **Keduanya**. Referensi warna asli tetap disertakan; mode **Keduanya** menambahkan baris hasil berwarna.
   - Format **vektor murni** (bukan raster/PNG) sehingga warna tiap objek masih bisa diubah di **CorelDRAW / Adobe Illustrator**.

## Progressive Web App (PWA)

Aplikasi dapat diinstal dari browser yang mendukung PWA. Setelah dibuka setidaknya sekali saat online, app shell dan aset same-origin yang sudah dimuat tersedia dari cache untuk membuka aplikasi saat offline. Fitur yang membutuhkan Supabase atau akses internet tetap memerlukan koneksi.

## Setup Supabase (untuk Mode Cloud)

Tanpa `.env.local`, aplikasi otomatis berjalan dalam **Mode Demo Lokal** (menggunakan IndexedDB browser + 4 contoh SVG bawaan) agar bisa langsung diuji.

Untuk menghubungkan ke Supabase:

1. Gunakan project Supabase Anda di [Dashboard](https://supabase.com/dashboard).
2. Sebelum menjalankan [`supabase/schema.sql`](./supabase/schema.sql) lewat **SQL Editor**, ganti setiap `GANTI_DENGAN_EMAIL_ADMIN` dengan email akun admin Supabase Anda. Script membuat tabel dan bucket, serta membatasi operasi upload/hapus ke email tersebut.
   Jika project sudah menjalankan migrasi pelacakan ID browser, jalankan [`supabase/stop_visitor_id_tracking.sql`](./supabase/stop_visitor_id_tracking.sql) untuk menghapus ID yang tersimpan dan menghentikan jadwal pembersihannya. Jika belum memiliki kolom sumber unduhan, jalankan [`supabase/download_source_migration.sql`](./supabase/download_source_migration.sql) terlebih dahulu. Riwayat tetap mencatat desain, nama file, waktu, sumber unduhan, dan nomor urut otomatis, tetapi tidak membedakan browser yang sama.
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

## Validasi

```bash
npm test
npm run lint
npm run build
```

GitHub Actions menjalankan ketiga pemeriksaan ini sebelum menerbitkan aplikasi.
