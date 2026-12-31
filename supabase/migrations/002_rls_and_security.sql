-- ============================================================================
-- FoodBridge AI (FOOD AI) — Supabase Migration 002: Row Level Security (RLS)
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

-- Direct INSERT/UPDATE/DELETE blocked for normal clients — use accept_donation_atomic()
-- and complete_transaction_atomic() RPC functions below.
