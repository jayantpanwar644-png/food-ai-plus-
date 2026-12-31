-- ============================================================================
-- FoodBridge AI (FOOD AI) — Supabase Migration 001: Core Schema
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
