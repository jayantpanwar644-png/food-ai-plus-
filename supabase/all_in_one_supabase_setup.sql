-- ============================================================================
-- FoodBridge AI (FOOD AI) — All-In-One Supabase SQL Editor Setup Script
-- Generated from migrations/001_schema.sql through 006_harden_rpc_grants.sql
-- ============================================================================

-- >>> FILE: 001_schema.sql <<<
-- ============================================================================
-- FoodBridge AI (FOOD AI) â€” Supabase Migration 001: Core Schema
-- Execute in Supabase SQL Editor (in order 001 -> 005) or use all_in_one script.
-- ============================================================================

create extension if not exists "pgcrypto";

-- Helper trigger function for updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- A. PROFILES (1:1 with Supabase auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  full_name         text not null check (char_length(trim(full_name)) >= 2),
  email             text not null unique,
  phone             text not null default '',
  role              text not null check (role in ('donor', 'ngo', 'receiver', 'delivery', 'admin')),
  organization_name text not null default '',
  address           text not null default '',
  city              text not null default '',
  latitude          double precision check (latitude is null or (latitude between -90 and 90)),
  longitude         double precision check (longitude is null or (longitude between -180 and 180)),
  avatar_url        text,
  vehicle_type      text,
  vehicle_number    text,
  service_radius_km double precision not null default 25 check (service_radius_km > 0),
  is_available      boolean not null default true,
  verified          boolean not null default false,
  is_active         boolean not null default true,
  created_at        timestamptz not null default timezone('utc', now()),
  updated_at        timestamptz not null default timezone('utc', now())
);

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_city on public.profiles (city);
create index if not exists idx_profiles_coords on public.profiles (latitude, longitude);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Automatically create a public.profiles row when a user signs up via Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  v_role := lower(coalesce(new.raw_user_meta_data ->> 'role', 'donor'));
  -- Never allow self-registration as admin via client metadata
  if v_role not in ('donor', 'ngo', 'receiver', 'delivery') then
    v_role := 'donor';
  end if;

  insert into public.profiles (
    id, full_name, email, phone, role, organization_name, address, city,
    latitude, longitude, vehicle_type, vehicle_number
  )
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    v_role,
    coalesce(new.raw_user_meta_data ->> 'organization_name', ''),
    coalesce(new.raw_user_meta_data ->> 'address', ''),
    coalesce(new.raw_user_meta_data ->> 'city', ''),
    nullif(new.raw_user_meta_data ->> 'latitude', '')::double precision,
    nullif(new.raw_user_meta_data ->> 'longitude', '')::double precision,
    nullif(new.raw_user_meta_data ->> 'vehicle_type', ''),
    nullif(new.raw_user_meta_data ->> 'vehicle_number', '')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- B. DONATIONS (Central shared feed visible to all eligible receivers/NGOs)
-- ----------------------------------------------------------------------------
create table if not exists public.donations (
  id                 uuid primary key default gen_random_uuid(),
  donation_code      text not null unique default (
    'DON-' || to_char(timezone('utc', now()), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  ),
  donor_id           uuid not null references public.profiles (id) on delete cascade,
  food_name          text not null check (char_length(trim(food_name)) >= 2),
  food_category      text not null,
  quantity           numeric(12, 2) not null check (quantity > 0),
  remaining_quantity numeric(12, 2) not null check (remaining_quantity >= 0),
  unit               text not null default 'kg' check (unit in ('kg', 'g', 'meals', 'packets', 'liters', 'boxes')),
  food_description   text not null default '',
  preparation_time   timestamptz not null,
  expiry_time        timestamptz not null,
  food_image         text,
  pickup_address     text not null check (char_length(trim(pickup_address)) >= 3),
  city               text not null default '',
  latitude           double precision not null check (latitude between -90 and 90),
  longitude          double precision not null check (longitude between -180 and 180),
  contact_number     text not null default '',
  delivery_mode      text not null default 'partner' check (delivery_mode in ('partner', 'self_pickup')),
  status             text not null default 'available' check (
    status in (
      'available', 'partially_claimed', 'accepted', 'pickup_scheduled',
      'collected', 'delivered', 'completed', 'cancelled', 'expired'
    )
  ),
  is_safe            boolean not null default true,
  safety_notes       text,
  created_at         timestamptz not null default timezone('utc', now()),
  updated_at         timestamptz not null default timezone('utc', now()),
  constraint chk_donations_remaining_lte_qty check (remaining_quantity <= quantity),
  constraint chk_donations_expiry_after_prep check (expiry_time > preparation_time)
);

-- Keep remaining_quantity synced to quantity on insert when caller omits it
create or replace function public.init_donation_remaining_qty()
returns trigger
language plpgsql
as $$
begin
  if new.remaining_quantity is null then
    new.remaining_quantity := new.quantity;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_donations_init_remaining on public.donations;
create trigger trg_donations_init_remaining
  before insert on public.donations
  for each row execute function public.init_donation_remaining_qty();

drop trigger if exists trg_donations_updated_at on public.donations;
create trigger trg_donations_updated_at
  before update on public.donations
  for each row execute function public.set_updated_at();

create index if not exists idx_donations_donor_id on public.donations (donor_id);
create index if not exists idx_donations_status_expiry on public.donations (status, expiry_time);
create index if not exists idx_donations_category on public.donations (food_category);
create index if not exists idx_donations_created_at on public.donations (created_at desc);
create index if not exists idx_donations_coords on public.donations (latitude, longitude);
-- Partial index optimizes the global receiver feed query
create index if not exists idx_donations_global_available
  on public.donations (created_at desc)
  where status in ('available', 'partially_claimed') and is_safe = true and remaining_quantity > 0;

-- ----------------------------------------------------------------------------
-- C. FOOD REQUESTS (Posted by Receivers / NGOs)
-- ----------------------------------------------------------------------------
create table if not exists public.food_requests (
  id                uuid primary key default gen_random_uuid(),
  request_code      text not null unique default (
    'REQ-' || to_char(timezone('utc', now()), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  ),
  receiver_id       uuid not null references public.profiles (id) on delete cascade,
  food_category     text not null,
  required_quantity numeric(12, 2) not null check (required_quantity > 0),
  unit              text not null default 'kg' check (unit in ('kg', 'g', 'meals', 'packets', 'liters', 'boxes')),
  number_of_people  integer not null check (number_of_people >= 1),
  required_before   timestamptz not null,
  urgency_level     text not null default 'normal' check (urgency_level in ('low', 'normal', 'high', 'critical')),
  delivery_address  text not null check (char_length(trim(delivery_address)) >= 3),
  city              text not null default '',
  latitude          double precision not null check (latitude between -90 and 90),
  longitude         double precision not null check (longitude between -180 and 180),
  max_distance_km   double precision not null default 25 check (max_distance_km > 0),
  notes             text,
  status            text not null default 'open' check (status in ('open', 'matched', 'accepted', 'fulfilled', 'cancelled', 'expired')),
  created_at        timestamptz not null default timezone('utc', now()),
  updated_at        timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_food_requests_updated_at on public.food_requests;
create trigger trg_food_requests_updated_at
  before update on public.food_requests
  for each row execute function public.set_updated_at();

create index if not exists idx_food_requests_receiver_id on public.food_requests (receiver_id);
create index if not exists idx_food_requests_status_deadline on public.food_requests (status, required_before);
create index if not exists idx_food_requests_category on public.food_requests (food_category);

-- ----------------------------------------------------------------------------
-- D. MATCHES (Computed real compatibility scores between donations & requests)
-- ----------------------------------------------------------------------------
create table if not exists public.matches (
  id               uuid primary key default gen_random_uuid(),
  donation_id      uuid not null references public.donations (id) on delete cascade,
  request_id       uuid references public.food_requests (id) on delete set null,
  donor_id         uuid not null references public.profiles (id) on delete cascade,
  receiver_id      uuid not null references public.profiles (id) on delete cascade,
  match_percentage numeric(5, 2) not null check (match_percentage between 0 and 100),
  distance_km      numeric(8, 2) not null default 0 check (distance_km >= 0),
  matched_quantity numeric(12, 2) not null check (matched_quantity > 0),
  score_breakdown  jsonb not null default '{}'::jsonb,
  status           text not null default 'suggested' check (
    status in ('suggested', 'accepted', 'rejected', 'expired', 'completed', 'cancelled')
  ),
  created_at       timestamptz not null default timezone('utc', now()),
  updated_at       timestamptz not null default timezone('utc', now())
);

create unique index if not exists uq_matches_donation_request
  on public.matches (donation_id, request_id)
  where request_id is not null;

create index if not exists idx_matches_donor_id on public.matches (donor_id);
create index if not exists idx_matches_receiver_id on public.matches (receiver_id);
create index if not exists idx_matches_status_score on public.matches (status, match_percentage desc);

drop trigger if exists trg_matches_updated_at on public.matches;
create trigger trg_matches_updated_at
  before update on public.matches
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- E. NOTIFICATIONS (Per-user real-time alerts)
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  title             text not null,
  message           text not null,
  notification_type text not null default 'info' check (
    notification_type in ('info', 'donation', 'request', 'match', 'accepted', 'delivery', 'completed', 'warning')
  ),
  related_id        uuid,
  is_read           boolean not null default false,
  created_at        timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, is_read, created_at desc);

-- ----------------------------------------------------------------------------
-- F. TRANSACTIONS (Immutable history of accepted & completed food rescues)
-- ----------------------------------------------------------------------------
create table if not exists public.transactions (
  id                  uuid primary key default gen_random_uuid(),
  transaction_code    text not null unique default (
    'TXN-' || to_char(timezone('utc', now()), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  ),
  donation_id         uuid not null references public.donations (id) on delete restrict,
  request_id          uuid references public.food_requests (id) on delete set null,
  match_id            uuid references public.matches (id) on delete set null,
  donor_id            uuid not null references public.profiles (id) on delete restrict,
  receiver_id         uuid not null references public.profiles (id) on delete restrict,
  delivery_partner_id uuid references public.profiles (id) on delete set null,
  delivery_mode       text not null default 'self_pickup' check (delivery_mode in ('partner', 'self_pickup')),
  quantity            numeric(12, 2) not null check (quantity > 0),
  unit                text not null default 'kg',
  status              text not null default 'accepted' check (
    status in ('accepted', 'pickup_scheduled', 'collected', 'delivered', 'completed', 'cancelled')
  ),
  notes               text,
  created_at          timestamptz not null default timezone('utc', now()),
  completed_at        timestamptz
);

create index if not exists idx_transactions_donation_id on public.transactions (donation_id);
create index if not exists idx_transactions_donor_id on public.transactions (donor_id, created_at desc);
create index if not exists idx_transactions_receiver_id on public.transactions (receiver_id, created_at desc);
create index if not exists idx_transactions_status on public.transactions (status);


-- >>> FILE: 002_rls_and_security.sql <<<
-- ============================================================================
-- FoodBridge AI (FOOD AI) â€” Supabase Migration 002: Row Level Security (RLS)
-- Strictly isolates private records while exposing ALL eligible available
-- donations to every authenticated receiver/NGO.
-- ============================================================================

-- Security-definer helpers avoid recursive RLS checks on public.profiles
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'admin', false);
$$;

create or replace function public.is_receiver()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('ngo', 'receiver'), false);
$$;

create or replace function public.is_donor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'donor', false);
$$;

-- Prevent clients from escalating their own role or verified status via UPDATE
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Changing user role is not allowed.';
    end if;
    if new.verified is distinct from old.verified then
      raise exception 'Changing verification status is restricted to administrators.';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'Changing account active status is restricted to administrators.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_no_escalation on public.profiles;
create trigger trg_profiles_no_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

-- Enable RLS on ALL tables
alter table public.profiles enable row level security;
alter table public.donations enable row level security;
alter table public.food_requests enable row level security;
alter table public.matches enable row level security;
alter table public.notifications enable row level security;
alter table public.transactions enable row level security;

-- ----------------------------------------------------------------------------
-- PROFILES POLICIES
-- ----------------------------------------------------------------------------
drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists profiles_select_counterparties on public.profiles;
create policy profiles_select_counterparties
  on public.profiles for select
  to authenticated
  using (
    -- Receivers/donors can view active donors' or delivery partners' basic org profiles
    (is_active = true and role in ('donor', 'delivery'))
    or exists (
      select 1 from public.transactions t
      where (t.donor_id = auth.uid() and t.receiver_id = profiles.id)
         or (t.receiver_id = auth.uid() and t.donor_id = profiles.id)
    )
  );

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id and role in ('donor', 'ngo', 'receiver', 'delivery'));

drop policy if exists profiles_update_own_or_admin on public.profiles;
create policy profiles_update_own_or_admin
  on public.profiles for update
  to authenticated
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- ----------------------------------------------------------------------------
-- DONATIONS POLICIES
-- Central requirement: ANY authenticated receiver/NGO sees ALL eligible
-- available donations from EVERY donor (no receiver_id restriction).
-- ----------------------------------------------------------------------------
drop policy if exists donations_select_receiver_available on public.donations;
create policy donations_select_receiver_available
  on public.donations for select
  to authenticated
  using (
    public.is_receiver()
    and status in ('available', 'partially_claimed')
    and is_safe = true
    and remaining_quantity > 0
    and expiry_time > timezone('utc', now())
  );

drop policy if exists donations_select_own_or_participant on public.donations;
create policy donations_select_own_or_participant
  on public.donations for select
  to authenticated
  using (
    donor_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.transactions t
      where t.donation_id = donations.id
        and (t.receiver_id = auth.uid() or t.delivery_partner_id = auth.uid())
    )
  );

drop policy if exists donations_insert_donor on public.donations;
create policy donations_insert_donor
  on public.donations for insert
  to authenticated
  with check (
    donor_id = auth.uid()
    and (public.is_donor() or public.is_admin())
    and expiry_time > timezone('utc', now())
  );

drop policy if exists donations_update_owner_only on public.donations;
create policy donations_update_owner_only
  on public.donations for update
  to authenticated
  using (donor_id = auth.uid() or public.is_admin())
  with check (donor_id = auth.uid() or public.is_admin());

drop policy if exists donations_delete_owner_unclaimed on public.donations;
create policy donations_delete_owner_unclaimed
  on public.donations for delete
  to authenticated
  using (
    public.is_admin()
    or (donor_id = auth.uid() and status in ('available', 'cancelled', 'expired'))
  );

-- ----------------------------------------------------------------------------
-- FOOD REQUESTS POLICIES
-- ----------------------------------------------------------------------------
drop policy if exists requests_select_own_or_donors_open on public.food_requests;
create policy requests_select_own_or_donors_open
  on public.food_requests for select
  to authenticated
  using (
    receiver_id = auth.uid()
    or public.is_admin()
    or (public.is_donor() and status = 'open')
  );

drop policy if exists requests_insert_receiver on public.food_requests;
create policy requests_insert_receiver
  on public.food_requests for insert
  to authenticated
  with check (receiver_id = auth.uid() and (public.is_receiver() or public.is_admin()));

drop policy if exists requests_update_owner_only on public.food_requests;
create policy requests_update_owner_only
  on public.food_requests for update
  to authenticated
  using (receiver_id = auth.uid() or public.is_admin())
  with check (receiver_id = auth.uid() or public.is_admin());

drop policy if exists requests_delete_owner_only on public.food_requests;
create policy requests_delete_owner_only
  on public.food_requests for delete
  to authenticated
  using (receiver_id = auth.uid() or public.is_admin());

-- ----------------------------------------------------------------------------
-- MATCHES POLICIES (Users only view/update matches they participate in)
-- ----------------------------------------------------------------------------
drop policy if exists matches_select_participants on public.matches;
create policy matches_select_participants
  on public.matches for select
  to authenticated
  using (donor_id = auth.uid() or receiver_id = auth.uid() or public.is_admin());

drop policy if exists matches_update_participants on public.matches;
create policy matches_update_participants
  on public.matches for update
  to authenticated
  using (donor_id = auth.uid() or receiver_id = auth.uid() or public.is_admin())
  with check (donor_id = auth.uid() or receiver_id = auth.uid() or public.is_admin());

-- Inserts into matches happen strictly via SECURITY DEFINER RPC functions

-- ----------------------------------------------------------------------------
-- NOTIFICATIONS POLICIES
-- ----------------------------------------------------------------------------
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- ----------------------------------------------------------------------------
-- TRANSACTIONS POLICIES (Immutable direct inserts; RPC-controlled mutations)
-- ----------------------------------------------------------------------------
drop policy if exists transactions_select_participants on public.transactions;
create policy transactions_select_participants
  on public.transactions for select
  to authenticated
  using (
    donor_id = auth.uid()
    or receiver_id = auth.uid()
    or delivery_partner_id = auth.uid()
    or public.is_admin()
  );

-- Direct INSERT/UPDATE/DELETE blocked for normal clients â€” use accept_donation_atomic()
-- and complete_transaction_atomic() RPC functions below.


-- >>> FILE: 003_functions_and_matching.sql <<<
-- ============================================================================
-- FoodBridge AI (FOOD AI) â€” Supabase Migration 003: Smart Matching & Atomic RPCs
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


-- >>> FILE: 004_storage.sql <<<
-- ============================================================================
-- FoodBridge AI (FOOD AI) â€” Supabase Migration 004: Storage Buckets & Policies
-- Buckets: food-images (5MB limit), organization-logos (5MB limit)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('food-images', 'food-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('organization-logos', 'organization-logos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read for food images & organization logos
drop policy if exists "Public read food images and logos" on storage.objects;
create policy "Public read food images and logos"
  on storage.objects for select
  using (bucket_id in ('food-images', 'organization-logos'));

-- Authenticated users can ONLY upload inside their own user folder: <auth.uid()>/filename
drop policy if exists "Users upload own food images and logos" on storage.objects;
create policy "Users upload own food images and logos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('food-images', 'organization-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users update own uploads" on storage.objects;
create policy "Users update own uploads"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('food-images', 'organization-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own uploads" on storage.objects;
create policy "Users delete own uploads"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('food-images', 'organization-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );


-- >>> FILE: 005_realtime.sql <<<
-- ============================================================================
-- FoodBridge AI (FOOD AI) â€” Supabase Migration 005: Realtime Publication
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


-- >>> FILE: 006_harden_rpc_grants.sql <<<
-- ============================================================================
-- FoodBridge AI (FOOD AI) â€” Supabase Migration 006: RPC Grant Hardening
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

