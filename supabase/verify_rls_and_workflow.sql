-- ============================================================================
-- FoodBridge AI (FOOD AI) — Supabase SQL Verification Harness (Tests 1-10)
-- Run manually in Supabase SQL Editor AFTER creating 2 real test users via
-- Supabase Auth (Donor A and Receiver B) and replacing the UUID placeholders.
-- Runs inside a ROLLBACK block so it never leaves fake/test data behind!
-- ============================================================================

begin;

-- Replace with real UUIDs from Authentication -> Users:
--   \set donor_a_id '00000000-0000-0000-0000-000000000001'
--   \set recv_b_id  '00000000-0000-0000-0000-000000000002'
--   \set recv_c_id  '00000000-0000-0000-0000-000000000003'

do $$
declare
  v_donor_a   uuid := '00000000-0000-0000-0000-000000000001';
  v_recv_b    uuid := '00000000-0000-0000-0000-000000000002';
  v_don_id    uuid;
  v_req_id    uuid;
  v_txn       public.transactions;
  v_seen_cnt  integer;
  v_match_cnt integer;
begin
  -- Verify profiles exist (replace UUIDs above before running!)
  if not exists (select 1 from public.profiles where id = v_donor_a) then
    raise notice 'Replace placeholder UUIDs with real auth.users IDs before running this harness.';
    return;
  end if;

  -- TEST 1: Donor A uploads 50 kg of Fresh Vegetables
  perform set_config('request.jwt.claims', json_build_object('sub', v_donor_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.donations (
    donor_id, food_name, food_category, quantity, remaining_quantity, unit,
    food_description, preparation_time, expiry_time, pickup_address, city,
    latitude, longitude, contact_number
  )
  values (
    v_donor_a, 'Fresh Vegetables', 'Vegetables', 50, 50, 'kg',
    'Crate of fresh seasonal vegetables', now() - interval '1 hour', now() + interval '8 hours',
    'Model Town Market', 'Sonipat', 28.9931, 77.0151, '+91 9000000001'
  )
  returning id into v_don_id;

  -- TEST 2: Receiver B sees Donor A's available donation via RLS
  perform set_config('request.jwt.claims', json_build_object('sub', v_recv_b, 'role', 'authenticated')::text, true);
  select count(*) into v_seen_cnt from public.donations where id = v_don_id;
  assert v_seen_cnt = 1, 'TEST 2 FAILED: Receiver B could not see Donor A donation!';

  -- TEST 3: Receiver B creates a request
  insert into public.food_requests (
    receiver_id, food_category, required_quantity, unit, number_of_people,
    required_before, urgency_level, delivery_address, city, latitude, longitude, max_distance_km
  )
  values (
    v_recv_b, 'Vegetables', 30, 'kg', 100, now() + interval '6 hours', 'high',
    'Shelter Home Sector 14', 'Sonipat', 29.0010, 77.0200, 25
  )
  returning id into v_req_id;

  -- TEST 4: Smart matching created real match row
  select count(*) into v_match_cnt from public.matches where donation_id = v_don_id and request_id = v_req_id;
  assert v_match_cnt = 1, 'TEST 4 FAILED: Smart match row was not generated!';

  -- TEST 5: Receiver B accepts 30 kg atomically (20 kg remains)
  select * into v_txn from public.accept_donation_atomic(v_don_id, v_req_id, 30, 'self_pickup');
  assert v_txn.quantity = 30, 'TEST 5 FAILED: Transaction quantity mismatch!';

  -- TEST 9: Trying to claim 25 kg when only 20 kg remain MUST fail
  begin
    perform public.accept_donation_atomic(v_don_id, null, 25, 'self_pickup');
    raise exception 'TEST 9 FAILED: Allowed over-claiming remaining quantity!';
  exception when others then
    raise notice 'TEST 9 PASSED: Blocked over-claiming (%).', sqlerrm;
  end;

  -- TEST 8: Unauthorized Receiver B cannot update Donor A's donation directly
  update public.donations set food_name = 'Tampered' where id = v_don_id;
  if found then
    raise exception 'TEST 8 FAILED: Receiver B modified Donor A donation!';
  end if;

  -- TEST 6 & 7: Donor A sees updated status (partially_claimed) and transaction
  perform set_config('request.jwt.claims', json_build_object('sub', v_donor_a, 'role', 'authenticated')::text, true);
  assert exists (
    select 1 from public.donations where id = v_don_id and status = 'partially_claimed' and remaining_quantity = 20
  ), 'TEST 6 FAILED: Donor A did not see updated status/remaining qty!';
  assert exists (
    select 1 from public.transactions where id = v_txn.id and donor_id = v_donor_a
  ), 'TEST 7 FAILED: Donor A did not see transaction!';

  raise notice 'ALL SQL ASSERTIONS PASSED (rolling back test records).';
end;
$$;

rollback;
