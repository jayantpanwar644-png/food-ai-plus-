-- ============================================================================
-- FoodBridge AI (FOOD AI) — Supabase Migration 003: Smart Matching & Atomic RPCs
-- Real deterministic 0-100 matching + concurrency-safe PostgreSQL transactions.
-- ============================================================================

-- Haversine great-circle distance in kilometers
create or replace function public.haversine_km(
  lat1 double precision,
  lon1 double precision,
  lat2 double precision,
  lon2 double precision
)
returns numeric
language sql
immutable
as $$
  select round((
    6371.0 * 2.0 * atan2(
      sqrt(
        power(sin(radians(lat2 - lat1) / 2.0), 2)
        + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2.0), 2)
      ),
      sqrt(greatest(0.0, 1.0 - (
        power(sin(radians(lat2 - lat1) / 2.0), 2)
        + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2.0), 2)
      )))
    )
  )::numeric, 2);
$$;

-- Deterministic 0-100 food compatibility score using:
-- Category (25%) + Quantity (20%) + Distance (20%) + Expiry/Freshness (15%)
-- + Preparation Time (10%) + Urgency (10%)
create or replace function public.calculate_match_score(
  p_donation public.donations,
  p_request  public.food_requests
)
returns jsonb
language plpgsql
stable
as $$
declare
  v_dist_km       numeric;
  v_cat_score     numeric := 25;
  v_qty_score     numeric := 0;
  v_dist_score    numeric := 0;
  v_exp_score     numeric := 0;
  v_prep_score    numeric := 70;
  v_urg_score     numeric := 60;
  v_rem_hours     numeric;
  v_prep_age_h    numeric;
  v_ratio         numeric;
  v_overall       numeric;
  v_eligible      boolean := true;
  v_reason        text := '';
begin
  v_dist_km := public.haversine_km(p_donation.latitude, p_donation.longitude, p_request.latitude, p_request.longitude);
  v_rem_hours := extract(epoch from (p_donation.expiry_time - timezone('utc', now()))) / 3600.0;
  v_prep_age_h := greatest(0, extract(epoch from (timezone('utc', now()) - p_donation.preparation_time)) / 3600.0);

  -- Hard gates
  if p_donation.status not in ('available', 'partially_claimed')
     or not p_donation.is_safe
     or p_donation.remaining_quantity <= 0 then
    v_eligible := false;
    v_reason := 'Donation is not currently available.';
  elsif v_rem_hours < 0.5 then
    v_eligible := false;
    v_reason := 'Donation is expired or has less than 30 minutes remaining.';
  elsif p_request.status <> 'open' then
    v_eligible := false;
    v_reason := 'Request is no longer open.';
  elsif v_dist_km > p_request.max_distance_km then
    v_eligible := false;
    v_reason := 'Distance exceeds receiver maximum radius.';
  elsif lower(p_request.food_category) = 'vegetarian' and lower(p_donation.food_category) = 'non-vegetarian' then
    v_eligible := false;
    v_reason := 'Non-Vegetarian donation conflicts with strict Vegetarian request.';
  end if;

  -- Category score (25%)
  if lower(p_donation.food_category) = lower(p_request.food_category) then
    v_cat_score := 100;
  elsif (lower(p_donation.food_category), lower(p_request.food_category)) in (
    ('vegetarian', 'cooked meals'), ('cooked meals', 'vegetarian'),
    ('bakery', 'snacks'), ('snacks', 'bakery'),
    ('vegetables', 'vegetarian'), ('vegetarian', 'vegetables'),
    ('packaged food', 'snacks'), ('fruits', 'snacks')
  ) then
    v_cat_score := 82;
  elsif lower(p_donation.food_category) = 'others' or lower(p_request.food_category) = 'others' then
    v_cat_score := 60;
  else
    v_cat_score := 25;
  end if;

  -- Quantity score (20%)
  v_ratio := p_donation.remaining_quantity / greatest(0.01, p_request.required_quantity);
  if v_ratio between 1.0 and 1.25 then
    v_qty_score := 100;
  elsif v_ratio >= 0.85 and v_ratio < 1.0 then
    v_qty_score := 90 + ((v_ratio - 0.85) / 0.15) * 10;
  elsif v_ratio > 1.25 then
    v_qty_score := greatest(55, 100 - (v_ratio - 1.25) * 20);
  elsif v_ratio >= 0.5 then
    v_qty_score := 60 + ((v_ratio - 0.5) / 0.35) * 30;
  else
    v_qty_score := greatest(20, (v_ratio / 0.5) * 60);
  end if;

  -- Distance score (20%)
  if v_dist_km <= 2 then
    v_dist_score := 100;
  else
    v_dist_score := greatest(30, 100 - ((v_dist_km - 2) / greatest(0.1, p_request.max_distance_km - 2)) * 70);
  end if;

  -- Expiry / remaining window score (15%)
  if v_rem_hours >= 8 then v_exp_score := 100;
  elsif v_rem_hours >= 4 then v_exp_score := 75 + ((v_rem_hours - 4) / 4.0) * 25;
  elsif v_rem_hours >= 2 then v_exp_score := 50 + ((v_rem_hours - 2) / 2.0) * 25;
  else v_exp_score := greatest(15, v_rem_hours * 25);
  end if;

  -- Preparation freshness score (10%)
  if v_prep_age_h <= 2 then v_prep_score := 100;
  elsif v_prep_age_h <= 6 then v_prep_score := 85;
  elsif v_prep_age_h <= 12 then v_prep_score := 68;
  else v_prep_score := 50;
  end if;

  -- Urgency bonus score (10%)
  v_urg_score := case p_request.urgency_level
    when 'critical' then 100
    when 'high' then 88
    when 'normal' then 72
    else 58
  end;

  if v_eligible then
    v_overall := round(least(100, greatest(0,
      0.25 * v_cat_score
      + 0.20 * v_qty_score
      + 0.20 * v_dist_score
      + 0.15 * v_exp_score
      + 0.10 * v_prep_score
      + 0.10 * v_urg_score
    )), 2);
  else
    v_overall := 0;
  end if;

  return jsonb_build_object(
    'is_eligible', v_eligible,
    'match_percentage', v_overall,
    'distance_km', v_dist_km,
    'reason', v_reason,
    'breakdown', jsonb_build_object(
      'category', round(v_cat_score, 1),
      'quantity', round(v_qty_score, 1),
      'distance', round(v_dist_score, 1),
      'expiry', round(v_exp_score, 1),
      'preparation', round(v_prep_score, 1),
      'urgency', round(v_urg_score, 1)
    )
  );
end;
$$;

-- Recompute real matches for a single donation and notify receivers/NGOs
create or replace function public.refresh_matches_for_donation(p_donation_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_don      public.donations;
  v_req      public.food_requests;
  v_res      jsonb;
  v_count    integer := 0;
  v_matched  numeric;
begin
  select * into v_don from public.donations where id = p_donation_id;
  if not found then
    return 0;
  end if;

  for v_req in
    select * from public.food_requests
    where status = 'open' and required_before > timezone('utc', now())
  loop
    v_res := public.calculate_match_score(v_don, v_req);
    if (v_res ->> 'is_eligible')::boolean then
      v_matched := least(v_don.remaining_quantity, v_req.required_quantity);
      insert into public.matches (
        donation_id, request_id, donor_id, receiver_id,
        match_percentage, distance_km, matched_quantity, score_breakdown, status
      )
      values (
        v_don.id, v_req.id, v_don.donor_id, v_req.receiver_id,
        (v_res ->> 'match_percentage')::numeric,
        (v_res ->> 'distance_km')::numeric,
        v_matched,
        v_res -> 'breakdown',
        'suggested'
      )
      on conflict (donation_id, request_id) where request_id is not null
      do update set
        match_percentage = excluded.match_percentage,
        distance_km = excluded.distance_km,
        matched_quantity = excluded.matched_quantity,
        score_breakdown = excluded.score_breakdown,
        status = case when matches.status = 'suggested' then 'suggested' else matches.status end,
        updated_at = timezone('utc', now());

      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

-- Recompute real matches for a single receiver request
create or replace function public.refresh_matches_for_request(p_request_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req      public.food_requests;
  v_don      public.donations;
  v_res      jsonb;
  v_count    integer := 0;
  v_matched  numeric;
begin
  select * into v_req from public.food_requests where id = p_request_id;
  if not found then
    return 0;
  end if;

  for v_don in
    select * from public.donations
    where status in ('available', 'partially_claimed')
      and is_safe = true
      and remaining_quantity > 0
      and expiry_time > timezone('utc', now())
  loop
    v_res := public.calculate_match_score(v_don, v_req);
    if (v_res ->> 'is_eligible')::boolean then
      v_matched := least(v_don.remaining_quantity, v_req.required_quantity);
      insert into public.matches (
        donation_id, request_id, donor_id, receiver_id,
        match_percentage, distance_km, matched_quantity, score_breakdown, status
      )
      values (
        v_don.id, v_req.id, v_don.donor_id, v_req.receiver_id,
        (v_res ->> 'match_percentage')::numeric,
        (v_res ->> 'distance_km')::numeric,
        v_matched,
        v_res -> 'breakdown',
        'suggested'
      )
      on conflict (donation_id, request_id) where request_id is not null
      do update set
        match_percentage = excluded.match_percentage,
        distance_km = excluded.distance_km,
        matched_quantity = excluded.matched_quantity,
        score_breakdown = excluded.score_breakdown,
        status = case when matches.status = 'suggested' then 'suggested' else matches.status end,
        updated_at = timezone('utc', now());

      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

-- Trigger: notify all active receivers & recompute matches on new donation
create or replace function public.on_donation_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'available' and new.is_safe and new.remaining_quantity > 0 then
    perform public.refresh_matches_for_donation(new.id);
    insert into public.notifications (user_id, title, message, notification_type, related_id)
    select p.id,
           'New Surplus Food Available',
           new.food_name || ' (' || new.remaining_quantity || ' ' || new.unit || ') posted near ' || coalesce(nullif(new.city, ''), new.pickup_address),
           'donation',
           new.id
    from public.profiles p
    where p.role in ('ngo', 'receiver') and p.is_active = true;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_donation_created on public.donations;
create trigger trg_donation_created
  after insert on public.donations
  for each row execute function public.on_donation_created();

-- Trigger: recompute matches when a receiver posts a food request
create or replace function public.on_request_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'open' then
    perform public.refresh_matches_for_request(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_request_created on public.food_requests;
create trigger trg_request_created
  after insert on public.food_requests
  for each row execute function public.on_request_created();

-- ----------------------------------------------------------------------------
-- ATOMIC ACCEPTANCE RPC (Prevents double acceptance & concurrent over-claiming)
-- ----------------------------------------------------------------------------
create or replace function public.accept_donation_atomic(
  p_donation_id         uuid,
  p_request_id          uuid default null,
  p_quantity            numeric default null,
  p_delivery_mode       text default 'self_pickup',
  p_delivery_partner_id uuid default null,
  p_notes               text default null
)
returns public.transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id   uuid := auth.uid();
  v_caller_role text;
  v_don         public.donations;
  v_req         public.food_requests;
  v_receiver_id uuid;
  v_claim_qty   numeric(12, 2);
  v_new_rem     numeric(12, 2);
  v_new_status  text;
  v_match_pct   numeric(5, 2) := 100;
  v_dist_km     numeric(8, 2) := 0;
  v_breakdown   jsonb := '{}'::jsonb;
  v_score_res   jsonb;
  v_match_id    uuid;
  v_txn         public.transactions;
begin
  if v_caller_id is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  select role into v_caller_role from public.profiles where id = v_caller_id;
  if v_caller_role not in ('ngo', 'receiver', 'admin') then
    raise exception 'Only receivers/NGOs or administrators can accept donations.' using errcode = '42501';
  end if;

  if p_delivery_mode not in ('partner', 'self_pickup') then
    raise exception 'Invalid delivery mode. Use partner or self_pickup.';
  end if;

  -- ROW-LEVEL LOCK: serializes concurrent accept attempts for the exact same donation
  select * into v_don from public.donations where id = p_donation_id for update;
  if not found then
    raise exception 'Donation not found.' using errcode = 'P0002';
  end if;

  if v_don.status not in ('available', 'partially_claimed') then
    raise exception 'This donation is no longer available (current status: %).', v_don.status using errcode = 'P0001';
  end if;

  if not v_don.is_safe or v_don.expiry_time <= timezone('utc', now()) then
    update public.donations set status = 'expired', remaining_quantity = 0, is_safe = false where id = v_don.id;
    raise exception 'This donation has expired and cannot be accepted.' using errcode = 'P0001';
  end if;

  if v_don.remaining_quantity <= 0 then
    raise exception 'No quantity remains available on this donation.' using errcode = 'P0001';
  end if;

  if p_request_id is not null then
    select * into v_req from public.food_requests where id = p_request_id for update;
    if not found then
      raise exception 'Linked food request not found.' using errcode = 'P0002';
    end if;
    if v_req.receiver_id <> v_caller_id and v_caller_role <> 'admin' then
      raise exception 'You cannot accept using another receiver''s request.' using errcode = '42501';
    end if;
    v_receiver_id := v_req.receiver_id;
    v_score_res := public.calculate_match_score(v_don, v_req);
    v_match_pct := greatest(0, (v_score_res ->> 'match_percentage')::numeric);
    v_dist_km := (v_score_res ->> 'distance_km')::numeric;
    v_breakdown := coalesce(v_score_res -> 'breakdown', '{}'::jsonb);
  else
    v_receiver_id := v_caller_id;
  end if;

  v_claim_qty := coalesce(p_quantity, v_don.remaining_quantity);
  if v_claim_qty <= 0 then
    raise exception 'Requested quantity must be greater than zero.';
  end if;
  if v_claim_qty > v_don.remaining_quantity then
    raise exception 'Insufficient quantity available. Requested %, remaining %.', v_claim_qty, v_don.remaining_quantity
      using errcode = 'P0001';
  end if;

  v_new_rem := v_don.remaining_quantity - v_claim_qty;
  v_new_status := case when v_new_rem = 0 then 'accepted' else 'partially_claimed' end;

  update public.donations
  set remaining_quantity = v_new_rem,
      status = v_new_status,
      delivery_mode = p_delivery_mode,
      updated_at = timezone('utc', now())
  where id = v_don.id;

  if p_request_id is not null then
    update public.food_requests
    set status = 'accepted', updated_at = timezone('utc', now())
    where id = p_request_id;
  end if;

  -- Upsert or create accepted match record
  if p_request_id is not null then
    insert into public.matches (
      donation_id, request_id, donor_id, receiver_id,
      match_percentage, distance_km, matched_quantity, score_breakdown, status
    )
    values (
      v_don.id, p_request_id, v_don.donor_id, v_receiver_id,
      v_match_pct, v_dist_km, v_claim_qty, v_breakdown, 'accepted'
    )
    on conflict (donation_id, request_id) where request_id is not null
    do update set
      matched_quantity = excluded.matched_quantity,
      status = 'accepted',
      updated_at = timezone('utc', now())
    returning id into v_match_id;
  else
    insert into public.matches (
      donation_id, request_id, donor_id, receiver_id,
      match_percentage, distance_km, matched_quantity, score_breakdown, status
    )
    values (
      v_don.id, null, v_don.donor_id, v_receiver_id,
      v_match_pct, v_dist_km, v_claim_qty, v_breakdown, 'accepted'
    )
    returning id into v_match_id;
  end if;

  -- Expire competing pending suggestions when donation is fully claimed
  if v_new_rem = 0 then
    update public.matches
    set status = 'expired', updated_at = timezone('utc', now())
    where donation_id = v_don.id and id <> v_match_id and status = 'suggested';
  end if;

  insert into public.transactions (
    donation_id, request_id, match_id, donor_id, receiver_id,
    delivery_partner_id, delivery_mode, quantity, unit, status, notes
  )
  values (
    v_don.id, p_request_id, v_match_id, v_don.donor_id, v_receiver_id,
    p_delivery_partner_id, p_delivery_mode, v_claim_qty, v_don.unit, 'accepted', p_notes
  )
  returning * into v_txn;

  -- Notify Donor and Receiver (including donor pickup address for self_pickup)
  insert into public.notifications (user_id, title, message, notification_type, related_id)
  values
    (
      v_don.donor_id,
      'Donation Claimed (' || p_delivery_mode || ')',
      v_claim_qty || ' ' || v_don.unit || ' of ' || v_don.food_name || ' was accepted by a receiver.',
      'accepted',
      v_txn.id
    ),
    (
      v_receiver_id,
      'Donation Confirmed',
      'Collect ' || v_claim_qty || ' ' || v_don.unit || ' of ' || v_don.food_name || ' from ' || v_don.pickup_address ||
      case when v_don.contact_number <> '' then ' (Phone: ' || v_don.contact_number || ')' else '' end || '.',
      'accepted',
      v_txn.id
    );

  return v_txn;
end;
$$;

-- ----------------------------------------------------------------------------
-- ATOMIC COMPLETION RPC
-- ----------------------------------------------------------------------------
create or replace function public.complete_transaction_atomic(p_transaction_id uuid)
returns public.transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_txn       public.transactions;
begin
  if v_caller_id is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  select * into v_txn from public.transactions where id = p_transaction_id for update;
  if not found then
    raise exception 'Transaction not found.' using errcode = 'P0002';
  end if;

  if v_caller_id <> v_txn.donor_id
     and v_caller_id <> v_txn.receiver_id
     and (v_txn.delivery_partner_id is null or v_caller_id <> v_txn.delivery_partner_id)
     and not public.is_admin() then
    raise exception 'Unauthorized to complete this transaction.' using errcode = '42501';
  end if;

  if v_txn.status in ('completed', 'cancelled') then
    raise exception 'Transaction is already %.', v_txn.status using errcode = 'P0001';
  end if;

  update public.transactions
  set status = 'completed', completed_at = timezone('utc', now())
  where id = v_txn.id
  returning * into v_txn;

  update public.matches set status = 'completed', updated_at = timezone('utc', now())
  where id = v_txn.match_id;

  if v_txn.request_id is not null then
    update public.food_requests set status = 'fulfilled', updated_at = timezone('utc', now())
    where id = v_txn.request_id;
  end if;

  update public.donations
  set status = 'completed', updated_at = timezone('utc', now())
  where id = v_txn.donation_id and remaining_quantity = 0;

  insert into public.notifications (user_id, title, message, notification_type, related_id)
  values
    (v_txn.donor_id, 'Donation Completed', 'Transaction ' || v_txn.transaction_code || ' is complete.', 'completed', v_txn.id),
    (v_txn.receiver_id, 'Order Completed', 'Transaction ' || v_txn.transaction_code || ' marked completed.', 'completed', v_txn.id);

  return v_txn;
end;
$$;

grant execute on function public.haversine_km(double precision, double precision, double precision, double precision) to authenticated;
grant execute on function public.refresh_matches_for_donation(uuid) to authenticated;
grant execute on function public.refresh_matches_for_request(uuid) to authenticated;
grant execute on function public.accept_donation_atomic(uuid, uuid, numeric, text, uuid, text) to authenticated;
grant execute on function public.complete_transaction_atomic(uuid) to authenticated;
