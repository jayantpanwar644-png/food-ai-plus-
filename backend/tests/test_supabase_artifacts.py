from datetime import datetime, timedelta, timezone
from pathlib import Path
import re

from fastapi import HTTPException
import jwt
import pytest

from app.core.config import settings
from app.core.supabase_auth import verify_supabase_access_token


ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "supabase" / "migrations"


def _strip_sql_comments_and_strings(sql: str) -> str:
    # Remove single-line comments and single-quoted string literals for paren balance checking
    sql = re.sub(r"--[^\n]*", "", sql)
    sql = re.sub(r"'(?:''|[^'])*'", "''", sql)
    return sql


def test_supabase_sql_migrations_syntax_and_completeness():
    files = sorted(MIGRATIONS.glob("*.sql"))
    assert [f.name for f in files] == [
        "001_schema.sql",
        "002_rls_and_security.sql",
        "003_functions_and_matching.sql",
        "004_storage.sql",
        "005_realtime.sql",
        "006_harden_rpc_grants.sql",
    ]

    combined = ""
    for f in files:
        raw = f.read_text(encoding="utf-8")
        assert raw.count("$$") % 2 == 0, f"Unbalanced $$ in {f.name}"
        stripped = _strip_sql_comments_and_strings(raw)
        assert stripped.count("(") == stripped.count(")"), f"Unbalanced parentheses in {f.name}"
        combined += "\n" + raw

    # Required 6 tables & core functions/policies
    for table in ("profiles", "donations", "food_requests", "matches", "notifications", "transactions"):
        assert f"create table if not exists public.{table}" in combined
        assert f"alter table public.{table} enable row level security;" in combined

    for fn in (
        "public.handle_new_user()",
        "public.prevent_role_escalation()",
        "public.haversine_km(",
        "public.calculate_match_score(",
        "public.refresh_matches_for_donation(",
        "public.refresh_matches_for_request(",
        "public.accept_donation_atomic(",
        "public.complete_transaction_atomic(",
    ):
        assert fn in combined, f"Missing SQL function {fn}"

    # Ensure previous coalesce(delivery_partner_id, v_caller_id) bypass cannot regress
    assert "coalesce(v_txn.delivery_partner_id, v_caller_id)" not in combined

    # Ensure atomic row locking, storage buckets, and realtime publication exist
    assert "for update;" in combined
    assert "'food-images'" in combined and "'organization-logos'" in combined
    assert "supabase_realtime" in combined
    assert "replica identity full" in combined

    # Ensure all_in_one script exists and matches all migrations
    all_in_one = (ROOT / "supabase" / "all_in_one_supabase_setup.sql").read_text(encoding="utf-8")
    assert all_in_one.count("$$") % 2 == 0
    for f in files:
        assert f.name in all_in_one


def test_no_service_role_key_exposed_in_frontend():
    src_dir = ROOT / "src"
    for p in src_dir.rglob("*"):
        if p.is_file() and p.suffix in {".ts", ".tsx", ".js", ".jsx"}:
            text = p.read_text(encoding="utf-8")
            assert "VITE_SUPABASE_SERVICE_ROLE" not in text, f"Forbidden env var in {p}"
            assert "service_role" not in text or "Never expose SUPABASE_SERVICE_ROLE_KEY" in text


def test_supabase_jwt_verification(monkeypatch):
    secret = "test-supabase-hs256-secret-key-min-32-chars"
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", secret)
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://demo-ref.supabase.co")

    now = datetime.now(timezone.utc)
    valid = jwt.encode(
        {
            "sub": "00000000-0000-0000-0000-000000000001",
            "aud": "authenticated",
            "iss": "https://demo-ref.supabase.co/auth/v1",
            "iat": now,
            "exp": now + timedelta(minutes=15),
        },
        secret,
        algorithm="HS256",
    )
    claims = verify_supabase_access_token(valid)
    assert claims["sub"] == "00000000-0000-0000-0000-000000000001"

    bad_aud = jwt.encode(
        {
            "sub": "00000000-0000-0000-0000-000000000001",
            "aud": "anon",
            "iss": "https://demo-ref.supabase.co/auth/v1",
            "exp": now + timedelta(minutes=15),
        },
        secret,
        algorithm="HS256",
    )
    with pytest.raises(HTTPException) as exc:
        verify_supabase_access_token(bad_aud)
    assert exc.value.status_code == 401

    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "")
    with pytest.raises(HTTPException) as exc2:
        verify_supabase_access_token(valid)
    assert exc2.value.status_code == 503
