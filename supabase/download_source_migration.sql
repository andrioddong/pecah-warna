-- Tandai unduhan berikutnya berdasarkan ada/tidaknya sesi autentikasi.
-- Riwayat sebelum migrasi tetap NULL karena sumbernya tidak dapat dipastikan.
alter table public.download_events
  add column if not exists source text;

alter table public.download_events
  drop constraint if exists download_events_source_check;

alter table public.download_events
  add constraint download_events_source_check
  check (source in ('admin', 'public'));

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
