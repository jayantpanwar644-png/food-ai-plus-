-- ============================================================================
-- FoodBridge AI (FOOD AI) — Supabase Migration 005: Realtime Publication
-- Streams live inserts/updates/deletes to connected dashboards automatically.
-- ============================================================================

alter table public.donations replica identity full;
alter table public.food_requests replica identity full;
alter table public.matches replica identity full;
alter table public.notifications replica identity full;
alter table public.transactions replica identity full;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['donations', 'food_requests', 'matches', 'notifications', 'transactions']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;
