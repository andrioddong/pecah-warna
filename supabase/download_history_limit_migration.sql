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
