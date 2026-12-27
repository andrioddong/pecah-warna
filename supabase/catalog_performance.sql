-- Apply this additive migration to an existing Supabase project.
-- It does not recreate or modify any admin policies.

create extension if not exists pg_trgm with schema extensions;

alter table public.designs
  add column if not exists preview_path text;

update storage.buckets
set allowed_mime_types = array['image/svg+xml', 'image/webp', 'image/png']
where id = 'svg-designs';

-- Preview backfill uses upsert, so admins need INSERT and UPDATE access only
-- within the previews/ folder. Replace the email placeholder before applying.
drop policy if exists "Admin can upload preview files" on storage.objects;
create policy "Admin can upload preview files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'svg-designs'
    and name like 'previews/%'
    and (auth.jwt() ->> 'email') = 'andrioddong@gmail.com'
  );

drop policy if exists "Admin can update preview files" on storage.objects;
create policy "Admin can update preview files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'svg-designs'
    and name like 'previews/%'
    and (auth.jwt() ->> 'email') = 'andrioddong@gmail.com'
  )
  with check (
    bucket_id = 'svg-designs'
    and name like 'previews/%'
    and (auth.jwt() ->> 'email') = 'andrioddong@gmail.com'
  );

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

create index if not exists designs_title_trgm_idx
  on public.designs using gin (lower(title) extensions.gin_trgm_ops);

create index if not exists designs_file_name_trgm_idx
  on public.designs using gin (lower(file_name) extensions.gin_trgm_ops);

create index if not exists designs_created_at_id_idx
  on public.designs (created_at desc, id desc);

create index if not exists designs_title_sort_idx
  on public.designs (lower(title) collate "C", id);

create index if not exists designs_color_count_created_at_idx
  on public.designs (color_count, created_at desc, id desc);

create index if not exists designs_color_count_title_idx
  on public.designs (color_count, lower(title) collate "C", id);
