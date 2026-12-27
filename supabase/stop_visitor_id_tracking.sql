-- Stop storing browser identifiers and remove previously recorded identifiers.
select cron.unschedule(jobid)
from cron.job
where jobname = 'expire-download-visitor-identifiers';

drop index if exists public.download_events_visitor_id_expires_at_idx;

alter table public.download_events
  drop column if exists visitor_id,
  drop column if exists visitor_id_expires_at;

drop function if exists public.record_anonymous_download(uuid, uuid);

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

notify pgrst, 'reload schema';
