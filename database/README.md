# FoodBridge AI — Database Schema & Setup

This folder documents and ships the **PostgreSQL 16** schema generated directly from the backend's Alembic migrations (`0001_initial_schema.py`, `0002_add_live_driver_location.py`, and `0003_add_delivery_mode.py`).

## Files

- `schema_postgresql.sql` — Complete PostgreSQL DDL exported by `alembic upgrade head --sql` (16 normalized tables, foreign keys, check constraints, unique constraints, indexes, and live driver GPS columns).

## Tables (16)

1. `users` — Accounts and roles (`donor`, `ngo`, `delivery`, `admin`).
2. `donor_profiles` — Donor organization metadata, coordinates, FSSAI license, verification flag.
3. `ngo_profiles` — NGO metadata, service radius, capacity, coordinates, verification flag.
4. `delivery_profiles` — Vehicle details, service radius, availability toggle, coordinates.
5. `password_reset_tokens` — SHA-256 hashed one-time password reset tokens with expiry.
6. `revoked_tokens` — Revoked JWT `jti` identifiers for server-side logout.
7. `donations` — Surplus food listings, quantities, preparation/expiry timestamps, safety screening status, `accepted_ngo_id`.
8. `donation_images` — Uploaded and validated food image metadata linked to `/uploads/...`.
9. `ngo_requirements` — NGO food needs, category, quantity, location, max distance, delivery time.
10. `matches` — Deterministic 5-factor match scores (`category`, `quantity`, `distance`, `freshness`, `pickup_feasibility`) and full JSON breakdown.
11. `donation_requests` — Donor-initiated offers and NGO-initiated pickup requests.
12. `delivery_assignments` — Unique 1:1 assignment per donation (`UNIQUE donation_id`), `delivery_mode` (`'partner'` or `'self_pickup'` with check constraint), stage status, volunteer info, and live GPS fields (`driver_latitude`, `driver_longitude`, `driver_speed_kmh`, `driver_location_updated_at`).
13. `delivery_history` — Auditable milestone status history for every donation/delivery.
14. `notifications` — Per-user real-time alerts and read timestamps.
15. `reported_issues` — User-reported delivery/safety problems and public contact inquiries.
16. `activity_logs` — Platform-wide audit trail.

## Option 1: Apply via Alembic (Recommended)

From `../backend/`:

```powershell
# Configure DATABASE_URL in backend/.env first
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m app.seed
```

## Option 2: Inspect / Apply SQL Directly in PostgreSQL

```bash
psql -U postgres -d foodbridge_ai -f database/schema_postgresql.sql
```

*(Note: After applying `schema_postgresql.sql` manually, Alembic's `alembic_version` table is already stamped at `0003_add_delivery_mode`.)*

## Regenerating `schema_postgresql.sql`

```powershell
cd backend
$env:DATABASE_URL = "postgresql+psycopg://postgres:postgres@127.0.0.1:5432/foodbridge_ai"
.\.venv\Scripts\alembic.exe upgrade head --sql > ..\database\schema_postgresql.sql
```
