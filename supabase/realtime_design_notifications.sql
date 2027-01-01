-- Enable Supabase Realtime INSERT events on public.designs so connected
-- clients (phones and desktops with the app open) can be notified right away
-- when an admin uploads a new design.
--
-- Safe to run more than once: the publication membership is added only when
-- the table is not already part of the supabase_realtime publication.
--
-- Note: Realtime respects Row Level Security. The existing public SELECT
-- policy on public.designs ("Public can read designs", using (true)) already
-- allows anon/authenticated clients to receive these INSERT events, so no
-- policy change is needed here.

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'designs'
  ) then
    alter publication supabase_realtime add table public.designs;
  end if;
end $$;
