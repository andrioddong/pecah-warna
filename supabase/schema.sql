-- =========================================================================
-- PecahWarna Sablon — Supabase Schema & RLS Policies
-- Hanya menyimpan file SVG hasil trace (hasil pecah warna tidak disimpan).
-- Jalankan script ini di Supabase Dashboard -> SQL Editor.
-- =========================================================================

-- 1. Tabel metadata desain SVG
create table if not exists public.designs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  file_name text not null,
  storage_path text not null,
  color_count integer not null default 0,
  aspect_ratio numeric not null default 1,
  palette text[] not null default '{}',
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- Index urutan terbaru
create index if not exists designs_created_at_idx on public.designs (created_at desc);

-- 2. Aktifkan Row Level Security (RLS)
alter table public.designs enable row level security;

-- Siapa saja boleh MELIHAT daftar & thumbnail desain SVG
drop policy if exists "Public can read designs" on public.designs;
create policy "Public can read designs"
  on public.designs for select
  using (true);

-- Hanya email admin yang sudah login boleh UPLOAD / UPDATE / DELETE.
-- Ganti alamat email di bawah dengan email akun admin Supabase sebelum menjalankan.
drop policy if exists "Admin can insert designs" on public.designs;
create policy "Admin can insert designs"
  on public.designs for insert
  to authenticated
  with check ((auth.jwt() ->> 'email') = 'GANTI_DENGAN_EMAIL_ADMIN');

drop policy if exists "Admin can update designs" on public.designs;
create policy "Admin can update designs"
  on public.designs for update
  to authenticated
  using ((auth.jwt() ->> 'email') = 'GANTI_DENGAN_EMAIL_ADMIN')
  with check ((auth.jwt() ->> 'email') = 'GANTI_DENGAN_EMAIL_ADMIN');

drop policy if exists "Admin can delete designs" on public.designs;
create policy "Admin can delete designs"
  on public.designs for delete
  to authenticated
  using ((auth.jwt() ->> 'email') = 'GANTI_DENGAN_EMAIL_ADMIN');

-- 3. Storage bucket publik untuk file .svg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'svg-designs',
  'svg-designs',
  true,
  5242880, -- maksimal 5 MB per file SVG
  array['image/svg+xml']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS: publik hanya boleh baca (GET)
drop policy if exists "Public can read svg files" on storage.objects;
create policy "Public can read svg files"
  on storage.objects for select
  using (bucket_id = 'svg-designs');

-- Storage RLS: hanya admin login boleh upload / hapus file SVG
drop policy if exists "Admin can upload svg files" on storage.objects;
create policy "Admin can upload svg files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'svg-designs'
    and (auth.jwt() ->> 'email') = 'GANTI_DENGAN_EMAIL_ADMIN'
  );

drop policy if exists "Admin can delete svg files" on storage.objects;
create policy "Admin can delete svg files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'svg-designs'
    and (auth.jwt() ->> 'email') = 'GANTI_DENGAN_EMAIL_ADMIN'
  );
