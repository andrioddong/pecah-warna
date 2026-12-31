-- =========================================================================
-- PecahWarna Sablon — Supabase Schema & RLS Policies
-- Menyimpan file SVG sumber dan log anonim ekspor PDF (hasil pecah warna tidak disimpan).
-- Jalankan script ini di Supabase Dashboard -> SQL Editor.
-- =========================================================================

-- 1. Tabel metadata desain SVG
create table if not exists public.designs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  catalog_number integer not null check (catalog_number > 0),
  file_name text not null,
  storage_path text not null,
  preview_path text,
  color_count integer not null default 0,
  aspect_ratio numeric not null default 1,
  palette text[] not null default '{}',
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create unique index if not exists designs_catalog_number_key
  on public.designs (catalog_number);

create table if not exists public.design_catalog_number_allocator (
  singleton boolean primary key default true check (singleton),
  next_candidate integer not null check (next_candidate > 0)
);

create table if not exists public.available_catalog_numbers (
  catalog_number integer primary key check (catalog_number > 0)
);

insert into public.design_catalog_number_allocator (singleton, next_candidate)
values (true, 1)
on conflict (singleton) do nothing;

create or replace function public.assign_design_catalog_number()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  reusable_number integer;
begin
  perform 1
  from public.design_catalog_number_allocator
  where singleton = true
  for update;

  with candidate as (
    select catalog_number
    from public.available_catalog_numbers
    order by catalog_number
    limit 1
    for update skip locked
  )
  delete from public.available_catalog_numbers available
  using candidate
  where available.catalog_number = candidate.catalog_number
  returning available.catalog_number into reusable_number;

  if reusable_number is not null then
    new.catalog_number := reusable_number;
  else
    select next_candidate
    into new.catalog_number
    from public.design_catalog_number_allocator
    where singleton = true;

    update public.design_catalog_number_allocator
    set next_candidate = new.catalog_number + 1
    where singleton = true;
  end if;

  return new;
end;
$$;

create or replace function public.release_design_catalog_number()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform 1
  from public.design_catalog_number_allocator
  where singleton = true
  for update;

  insert into public.available_catalog_numbers (catalog_number)
  values (old.catalog_number)
  on conflict (catalog_number) do nothing;

  return old;
end;
$$;

drop trigger if exists designs_assign_catalog_number on public.designs;
create trigger designs_assign_catalog_number
  before insert on public.designs
  for each row
  execute function public.assign_design_catalog_number();

drop trigger if exists designs_release_catalog_number on public.designs;
create trigger designs_release_catalog_number
  after delete on public.designs
  for each row
  execute function public.release_design_catalog_number();

revoke all on table public.design_catalog_number_allocator, public.available_catalog_numbers
  from public, anon, authenticated;
revoke all on function public.assign_design_catalog_number() from public, anon, authenticated;
revoke all on function public.release_design_catalog_number() from public, anon, authenticated;

-- Index urutan terbaru
create index if not exists designs_created_at_idx on public.designs (created_at desc);
create index if not exists designs_created_at_id_idx
  on public.designs (created_at desc, id desc);
create index if not exists designs_title_sort_idx
  on public.designs (lower(title) collate "C", id);
create index if not exists designs_color_count_created_at_idx
  on public.designs (color_count, created_at desc, id desc);
create index if not exists designs_color_count_title_idx
  on public.designs (color_count, lower(title) collate "C", id);
create extension if not exists pg_trgm with schema extensions;
create index if not exists designs_title_trgm_idx
  on public.designs using gin (lower(title) extensions.gin_trgm_ops);
create index if not exists designs_file_name_trgm_idx
  on public.designs using gin (lower(file_name) extensions.gin_trgm_ops);

-- Ambil metadata galeri per halaman agar katalog tidak mengunduh seluruh daftar sekaligus.
create or replace function public.fetch_design_page(
  p_offset integer default 0,
  p_limit integer default 25,
  p_search text default '',
  p_filter text default 'all'
)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with filtered_designs as materialized (
    select d.*
    from public.designs d
    where (
      coalesce(p_search, '') = ''
      or lower(d.title) like '%' || replace(replace(replace(lower(p_search), '!', '!!'), '%', '!%'), '_', '!_') || '%' escape '!'
      or lower(d.file_name) like '%' || replace(replace(replace(lower(p_search), '!', '!!'), '%', '!%'), '_', '!_') || '%' escape '!'
      or lpad(d.catalog_number::text, 4, '0') like '%' || replace(replace(replace(lower(p_search), '!', '!!'), '%', '!%'), '_', '!_') || '%' escape '!'
    )
    and (
      p_filter not in ('black-and-white', 'color')
      or (p_filter = 'black-and-white' and d.color_count = 1)
      or (p_filter = 'color' and d.color_count > 1)
    )
  ),
  page_designs as (
    select *
    from filtered_designs
    order by
      case when p_filter = 'newest' then created_at end desc,
      case when p_filter = 'newest' then catalog_number end desc,
      case when p_filter <> 'newest' then catalog_number end asc,
      id asc
    limit least(greatest(coalesce(p_limit, 25), 1), 48)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered_designs),
    'designs', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', id,
            'title', title,
            'catalog_number', catalog_number,
            'file_name', file_name,
            'storage_path', storage_path,
            'preview_path', preview_path,
            'color_count', color_count,
            'aspect_ratio', aspect_ratio,
            'palette', palette,
            'created_at', created_at
          )
          order by
            case when p_filter = 'newest' then created_at end desc,
            case when p_filter = 'newest' then catalog_number end desc,
            case when p_filter <> 'newest' then catalog_number end asc,
            id asc
        )
        from page_designs
      ),
      '[]'::jsonb
    )
  );
$$;

revoke all on function public.fetch_design_page(integer, integer, text, text) from public;
grant execute on function public.fetch_design_page(integer, integer, text, text) to anon, authenticated;
notify pgrst, 'reload schema';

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

-- 3. Storage bucket publik untuk SVG sumber dan pratinjau raster
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'svg-designs',
  'svg-designs',
  true,
  5242880, -- maksimal 5 MB per file SVG
  array['image/svg+xml', 'image/webp', 'image/png']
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

drop policy if exists "Admin can update preview files" on storage.objects;
create policy "Admin can update preview files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'svg-designs'
    and name like 'previews/%'
    and (auth.jwt() ->> 'email') = 'GANTI_DENGAN_EMAIL_ADMIN'
  )
  with check (
    bucket_id = 'svg-designs'
    and name like 'previews/%'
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

-- 4. Catatan ekspor PDF dengan nomor urut otomatis.
create table if not exists public.download_events (
  id bigint generated always as identity primary key,
  design_id uuid references public.designs(id) on delete set null,
  design_title text not null,
  file_name text not null,
  source text check (source in ('admin', 'public')),
  created_at timestamptz not null default now()
);

create index if not exists download_events_created_at_id_idx
  on public.download_events (created_at desc, id desc);

create or replace function public.trim_download_events()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(735104, 50);

  delete from public.download_events
  where id in (
    select id
    from public.download_events
    order by created_at desc, id desc
    offset 50
  );

  return null;
end;
$$;

revoke all on function public.trim_download_events() from public, anon, authenticated;

drop trigger if exists download_events_keep_latest_50 on public.download_events;
create trigger download_events_keep_latest_50
  after insert on public.download_events
  for each statement
  execute function public.trim_download_events();

delete from public.download_events
where id in (
  select id
  from public.download_events
  order by created_at desc, id desc
  offset 50
);

alter table public.download_events enable row level security;

drop policy if exists "Admin can read download events" on public.download_events;
create policy "Admin can read download events"
  on public.download_events for select
  to authenticated
  using ((auth.jwt() ->> 'email') = 'GANTI_DENGAN_EMAIL_ADMIN');

revoke all on public.download_events from anon, authenticated;
grant select on public.download_events to authenticated;

create or replace function public.record_anonymous_download(p_design_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.download_events (design_id, design_title, file_name, source)
  select id, title, file_name, case when auth.uid() is not null then 'admin' else 'public' end
  from public.designs
  where id = p_design_id;

  if not found then
    raise exception 'Desain unduhan tidak ditemukan.';
  end if;
end;
$$;

revoke all on function public.record_anonymous_download(uuid) from public;
grant execute on function public.record_anonymous_download(uuid) to anon, authenticated;
