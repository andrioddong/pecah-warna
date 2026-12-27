-- Tandai unduhan berikutnya berdasarkan ada/tidaknya sesi autentikasi.
-- Riwayat sebelum migrasi tetap NULL karena sumbernya tidak dapat dipastikan.
alter table public.download_events
  add column if not exists source text;

alter table public.download_events
  add column if not exists visitor_id uuid,
  add column if not exists visitor_id_expires_at timestamptz;

create index if not exists download_events_visitor_id_expires_at_idx
  on public.download_events (visitor_id_expires_at)
  where visitor_id_expires_at is not null;

alter table public.download_events
  drop constraint if exists download_events_source_check;

alter table public.download_events
  add constraint download_events_source_check
  check (source in ('admin', 'public'));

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

notify pgrst, 'reload schema';
