-- =========================================================================
-- PecahWarna Sablon — Supabase Schema & RLS Policies
-- Menyimpan file SVG sumber dan log anonim ekspor PDF (hasil pecah warna tidak disimpan).
-- Jalankan script ini di Supabase Dashboard -> SQL Editor.
-- =========================================================================

-- 1. Tabel metadata desain SVG
create table if not exists public.designs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  file_name text not null,
  storage_path text not null,
  preview_path text,
  color_count integer not null default 0,
  aspect_ratio numeric not null default 1,
  palette text[] not null default '{}',
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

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
      case when p_filter <> 'newest' then title end asc,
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
            case when p_filter <> 'newest' then title end asc,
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

-- 4. Catatan ekspor PDF; ID acak browser dihapus setelah 90 hari.
-- Tidak menyimpan nama, email, IP, atau lokasi.
create table if not exists public.download_events (
  id bigint generated always as identity primary key,
  design_id uuid references public.designs(id) on delete set null,
  design_title text not null,
  file_name text not null,
  source text check (source in ('admin', 'public')),
  visitor_id uuid,
  visitor_id_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists download_events_created_at_idx
  on public.download_events (created_at desc);
create index if not exists download_events_visitor_id_expires_at_idx
  on public.download_events (visitor_id_expires_at)
  where visitor_id_expires_at is not null;

alter table public.download_events enable row level security;

drop policy if exists "Admin can read download events" on public.download_events;
create policy "Admin can read download events"
  on public.download_events for select
  to authenticated
  using ((auth.jwt() ->> 'email') = 'GANTI_DENGAN_EMAIL_ADMIN');

revoke all on public.download_events from anon, authenticated;
grant select on public.download_events to authenticated;

drop function if exists public.record_anonymous_download(uuid);
create or replace function public.record_anonymous_download(
  p_design_id uuid,
  p_visitor_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_visitor_id is null then
    raise exception 'ID anonim browser wajib disertakan.';
  end if;

  insert into public.download_events (
    design_id,
    design_title,
    file_name,
    source,
    visitor_id,
    visitor_id_expires_at
  )
  select
    id,
    title,
    file_name,
    case when auth.uid() is not null then 'admin' else 'public' end,
    p_visitor_id,
    now() + interval '90 days'
  from public.designs
  where id = p_design_id;

  if not found then
    raise exception 'Desain unduhan tidak ditemukan.';
  end if;
end;
$$;

revoke all on function public.record_anonymous_download(uuid, uuid) from public;
grant execute on function public.record_anonymous_download(uuid, uuid) to anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule(jobid)
from cron.job
where jobname = 'expire-download-visitor-identifiers';

select cron.schedule(
  'expire-download-visitor-identifiers',
  '15 3 * * *',
  $job$
    update public.download_events
    set visitor_id = null, visitor_id_expires_at = null
    where visitor_id_expires_at <= now()
  $job$
);
