# FoodBridge AI (FOOD AI) — Supabase Setup Guide

Complete, production-ready **PostgreSQL + Auth + RLS + RPC + Storage + Realtime** setup for FoodBridge AI.

> **Security Rule:** **NEVER** place `SUPABASE_SERVICE_ROLE_KEY` in frontend code or any `VITE_*` variable. Frontend uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

---

## Folder Contents

| File | Purpose |
| --- | --- |
| `migrations/001_schema.sql` | 6 normalized tables (`profiles`, `donations`, `food_requests`, `matches`, `notifications`, `transactions`), FKs, indexes, partial index for the global receiver feed, check constraints, `updated_at` triggers, `auth.users` → `profiles` trigger. |
| `migrations/002_rls_and_security.sql` | Row Level Security (RLS) on every table, privilege-escalation trigger blocking client role/verification edits, global read policy for eligible donations across ALL donors. |
| `migrations/003_functions_and_matching.sql` | `haversine_km()`, `calculate_match_score()` (0–100 deterministic score: category 25%, quantity 20%, distance 20%, expiry 15%, preparation time 10%, urgency 10%), auto-match & notification triggers, `accept_donation_atomic()` (`SELECT ... FOR UPDATE` preventing double acceptance & partial over-claiming), `complete_transaction_atomic()`. |
| `migrations/004_storage.sql` | Creates `food-images` & `organization-logos` buckets (5 MB limit, jpeg/png/webp) with user-scoped upload/update/delete RLS policies. |
| `migrations/005_realtime.sql` | Adds `donations`, `food_requests`, `matches`, `notifications`, and `transactions` to `supabase_realtime` publication with `REPLICA IDENTITY FULL`. |
| `all_in_one_supabase_setup.sql` | Single-paste combined script (`001` → `005`) for Supabase SQL Editor. |
| `verify_rls_and_workflow.sql` | Rollback-safe SQL assertion harness covering Tests 1–10. |

---

## Step-by-Step Supabase Configuration

### Step 1: Create a Supabase Project
1. Go to [https://supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
2. Choose a strong database password (save it securely) and nearest region.

### Step 2: Run the Database Migrations
1. In your Supabase project, open **SQL Editor → New query**.
2. Paste the entire contents of `supabase/all_in_one_supabase_setup.sql` (or run `001` through `005` sequentially).
3. Click **Run** and confirm success.

### Step 3: Copy API Keys & Connection String
In **Project Settings → API**:
- **Project URL** → `VITE_SUPABASE_URL` (frontend) & `SUPABASE_URL` (backend)
- **`anon` public key** → `VITE_SUPABASE_ANON_KEY` (frontend) & `SUPABASE_ANON_KEY` (backend)
- **`service_role` secret key** → `SUPABASE_SERVICE_ROLE_KEY` (**backend only — never frontend!**)
- **JWT Secret** → `SUPABASE_JWT_SECRET` (**backend only**)

In **Project Settings → Database → Connection string (Transaction pooler / URI)**:
- Copy the pooler URI (port `6543`) and convert the scheme to `postgresql+psycopg://` with `?sslmode=require` for `backend/.env` `DATABASE_URL`.

### Step 4: Configure Authentication URLs
In **Authentication → URL Configuration**:
- **Site URL:** `http://localhost:5174` (replace with your production domain later)
- **Redirect URLs:**
  - `http://localhost:5173/reset-password`
  - `http://localhost:5174/reset-password`
  - `http://localhost:5174/**`

### Step 5: Configure Environment Variables

**Frontend (`.env` in project root):**
```env
VITE_DATA_PROVIDER=api            # switch to 'supabase' when ready to use direct Supabase service layer
VITE_API_BASE_URL=http://127.0.0.1:8001/api
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
```

**Backend (`backend/.env`):**
```env
DATABASE_URL=postgresql+psycopg://postgres.YOUR_PROJECT_REF:YOUR_DB_PASSWORD@aws-0-REGION.pooler.supabase.com:6543/postgres?sslmode=require
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
SUPABASE_JWT_SECRET=YOUR_SUPABASE_JWT_SECRET
```

### Step 6: Run Verification Tests 1–10
1. Create two real accounts (`Donor A` and `Receiver B`) via Supabase Auth (or the app's Register page).
2. Copy their UUIDs from **Authentication → Users** into `supabase/verify_rls_and_workflow.sql`.
3. Run it in **SQL Editor** — it asserts visibility, smart matching, atomic acceptance, over-claim blocking, unauthorized-update blocking, donor/receiver transaction history, and rolls back automatically so zero test clutter remains.
