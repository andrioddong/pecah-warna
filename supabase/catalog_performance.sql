-- Apply this additive migration to an existing Supabase project.
-- It does not recreate or modify any admin policies.

create extension if not exists pg_trgm with schema extensions;

alter table public.designs
  add column if not exists preview_path text;

alter table public.designs
  add column if not exists catalog_number integer;

with ranked_designs as (
  select id, row_number() over (order by created_at asc, id asc) as rank_index
  from public.designs
  where catalog_number is null
),
available_numbers as (
  select available.catalog_number,
         row_number() over (order by available.catalog_number) as rank_index
  from generate_series(1, (select count(*) from public.designs)) as available(catalog_number)
  where not exists (
    select 1
    from public.designs existing
    where existing.catalog_number = available.catalog_number
  )
)
update public.designs design
set catalog_number = available_numbers.catalog_number
from ranked_designs
join available_numbers using (rank_index)
where design.id = ranked_designs.id;

alter table public.designs
  alter column catalog_number set not null;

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

insert into public.available_catalog_numbers (catalog_number)
select available.catalog_number
from generate_series(1, coalesce((select max(catalog_number) from public.designs), 0)) as available(catalog_number)
where not exists (
  select 1
  from public.designs existing
  where existing.catalog_number = available.catalog_number
)
on conflict (catalog_number) do nothing;

update public.design_catalog_number_allocator
set next_candidate = greatest(
  next_candidate,
  coalesce((select max(catalog_number) + 1 from public.designs), 1)
)
where singleton = true;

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
