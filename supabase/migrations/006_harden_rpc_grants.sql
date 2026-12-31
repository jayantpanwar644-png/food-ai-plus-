-- ============================================================================
-- FoodBridge AI (FOOD AI) — Supabase Migration 006: RPC Grant Hardening
-- Ensures unauthenticated (anon) callers cannot invoke internal RPC functions,
-- while authenticated users get explicit table grants governed strictly by RLS.
-- ============================================================================

-- Revoke PUBLIC/anon execute privileges from mutating/internal RPCs
revoke execute on function public.refresh_matches_for_donation(uuid) from public, anon;
revoke execute on function public.refresh_matches_for_request(uuid) from public, anon;
revoke execute on function public.accept_donation_atomic(uuid, uuid, numeric, text, uuid, text) from public, anon;
revoke execute on function public.complete_transaction_atomic(uuid) from public, anon;
revoke execute on function public.haversine_km(double precision, double precision, double precision, double precision) from public, anon;

-- Grant execute strictly to authenticated users
grant execute on function public.haversine_km(double precision, double precision, double precision, double precision) to authenticated;
grant execute on function public.refresh_matches_for_donation(uuid) to authenticated;
grant execute on function public.refresh_matches_for_request(uuid) to authenticated;
grant execute on function public.accept_donation_atomic(uuid, uuid, numeric, text, uuid, text) to authenticated;
grant execute on function public.complete_transaction_atomic(uuid) to authenticated;

-- Explicit table grants for authenticated role (all row access remains gated by RLS)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.donations to authenticated;
grant select, insert, update, delete on public.food_requests to authenticated;
grant select, insert, update, delete on public.matches to authenticated;
grant select, insert, update on public.notifications to authenticated;
grant select on public.transactions to authenticated;
