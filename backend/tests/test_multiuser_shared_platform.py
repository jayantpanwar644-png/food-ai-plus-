from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
import tempfile
import threading

from conftest import register_actor
from fastapi import HTTPException
from sqlalchemy.orm import Session, sessionmaker

from app.core.realtime import realtime
from app.database.base import Base
from app.database.session import create_db_engine
from app.models.donation import Donation
from app.models.tracking import DeliveryAssignment
from app.models.user import User
from app.services.matching import expire_stale_donations
from app.services.workflow import atomic_accept_donation


def _make_donation(client, donor_headers, food_name, category, qty_kg=10.0, people=30, city="Sonipat", hours=8):
    now = datetime.now(timezone.utc)
    resp = client.post(
        "/api/donations",
        headers=donor_headers,
        json={
            "food_name": food_name,
            "food_category": category,
            "food_description": f"Fresh {food_name} packed hygienically for redistribution.",
            "available_quantity_kg": qty_kg,
            "preparation_date": now.strftime("%Y-%m-%d"),
            "preparation_time": "12:00",
            "expiry_date": (now + timedelta(days=1)).strftime("%Y-%m-%d"),
            "safe_consumption_deadline": (now + timedelta(hours=hours)).isoformat(),
            "food_condition": "freshly_cooked",
            "storage_condition": "hot_held",
            "estimated_people_served": people,
            "pickup_location": city,
            "complete_address": f"Main Road, {city}",
            "latitude": 28.9931,
            "longitude": 77.0151,
            "contact_number": "+91 9811001100",
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_multiuser_tests_1_to_7_visibility_realtime_and_isolation(client):
    # Create 3 distinct donors and 2 distinct receivers
    donor_a = register_actor(client, role="donor", email="mu_donor_a@example.org", org_name="Donor Kitchen A")
    donor_b = register_actor(client, role="donor", email="mu_donor_b@example.org", org_name="Donor Kitchen B")
    donor_c = register_actor(client, role="donor", email="mu_donor_c@example.org", org_name="Donor Kitchen C")
    recv_a = register_actor(client, role="ngo", email="mu_recv_a@example.org", org_name="Receiver NGO A")
    recv_b = register_actor(client, role="ngo", email="mu_recv_b@example.org", org_name="Receiver NGO B")

    # TEST 1-3: Donor A, B, C upload 3 donations into the single central DB
    don_a = _make_donation(client, donor_a["headers"], "Steamed Rice", "Vegetarian", qty_kg=10.0)
    don_b = _make_donation(client, donor_b["headers"], "Fresh Vegetables", "Vegetables", qty_kg=20.0)
    don_c = _make_donation(client, donor_c["headers"], "Cooked Meals", "Cooked Meals", qty_kg=15.0)

    # All unique IDs and donation codes; required fields present
    ids = {don_a["id"], don_b["id"], don_c["id"]}
    codes = {don_a["donation_code"], don_b["donation_code"], don_c["donation_code"]}
    assert len(ids) == 3 and len(codes) == 3
    for d in (don_a, don_b, don_c):
        for field in (
            "id", "donation_code", "donor_id", "food_name", "food_category",
            "available_quantity_kg", "preparation_date", "preparation_time",
            "safe_consumption_deadline", "pickup_location", "status", "created_at",
        ):
            assert field in d and d[field] is not None

    # Unauthenticated access rejected
    assert client.get("/api/donations/available").status_code == 401

    # TEST 4: Receiver A sees ALL 3 donations from A, B, and C
    feed_a = client.get("/api/donations/available", headers=recv_a["headers"]).json()
    assert {d["id"] for d in feed_a} == ids

    # TEST 5: Receiver B (separate account/session) ALSO sees ALL 3 donations
    feed_b = client.get("/api/donations/available", headers=recv_b["headers"]).json()
    assert {d["id"] for d in feed_b} == ids

    # Intentional category filter works without hiding unfiltered feed
    veg_only = client.get("/api/donations/available?category=Vegetables", headers=recv_a["headers"]).json()
    assert [d["id"] for d in veg_only] == [don_b["id"]]

    # Security / Data Isolation: donors cannot modify or inspect another donor's donation
    assert client.get(f"/api/donations/{don_b['id']}", headers=donor_a["headers"]).status_code == 403
    assert client.put(
        f"/api/donations/{don_b['id']}",
        headers=donor_a["headers"],
        json={"food_name": "Hacked Name"},
    ).status_code == 403
    assert client.post(f"/api/donations/{don_b['id']}/cancel", headers=donor_a["headers"]).status_code == 403

    # TEST 6: Receiver A stays connected via WebSocket while Donor B uploads Donation D
    with client.websocket_connect(f"/api/ws?token={recv_a['token']}") as ws_a, client.websocket_connect(
        f"/api/ws?token={recv_b['token']}"
    ) as ws_b:
        assert ws_a.receive_json()["event"] == "connected"
        assert ws_b.receive_json()["event"] == "connected"

        don_d = _make_donation(client, donor_b["headers"], "Bakery Bread", "Bakery", qty_kg=12.0)

        # Both receivers receive real-time donation_created without polling or refresh
        seen_a = []
        for _ in range(4):
            msg = ws_a.receive_json()
            seen_a.append(msg)
            if msg["event"] == "donation_created":
                break
        assert any(m["event"] == "donation_created" and m["data"]["donation_id"] == don_d["id"] for m in seen_a)

        # TEST 7: Receiver A accepts Donation A -> Receiver B gets post-commit donation_accepted and A disappears
        acc = client.post(
            f"/api/donations/{don_a['id']}/accept",
            headers=recv_a["headers"],
            json={"delivery_mode": "self_pickup"},
        )
        assert acc.status_code == 200, acc.text

        seen_b = []
        for _ in range(6):
            msg = ws_b.receive_json()
            seen_b.append(msg)
            if msg["event"] == "donation_accepted":
                break
        assert any(m["event"] == "donation_accepted" and m["data"]["donation_id"] == don_a["id"] for m in seen_b)

    # Receiver B's available list no longer contains A, still contains B, C, D
    after_b = client.get("/api/donations/available", headers=recv_b["headers"]).json()
    assert {d["id"] for d in after_b} == {don_b["id"], don_c["id"], don_d["id"]}

    # Receiver B cannot access or mutate Receiver A's accepted donation
    assert client.get(f"/api/donations/{don_a['id']}", headers=recv_b["headers"]).status_code == 403
    assert client.post(f"/api/donations/{don_a['id']}/accept", headers=recv_b["headers"]).status_code == 409

    # Real analytics reflect exact DB counts (4 donations, 1 accepted/saved)
    pub = client.get("/api/dashboard/public").json()
    assert pub["total_donations_count"] == 4
    assert pub["active_donors_count"] == 3
    assert pub["active_ngos_count"] == 2
    assert pub["total_food_saved_kg"] == 10.0


def test_expired_donation_hidden_and_match_invalidated(client, db_session: Session):
    donor = register_actor(client, role="donor", email="exp_d@example.org")
    ngo = register_actor(client, role="ngo", email="exp_n@example.org")

    now = datetime.now(timezone.utc)
    req_resp = client.post(
        "/api/requirements",
        headers=ngo["headers"],
        json={
            "required_food_name": "Vegetarian Meals",
            "food_category": "Vegetarian",
            "required_quantity_kg": 10.0,
            "people_to_feed": 30,
            "preferred_pickup_location": "Sonipat",
            "complete_address": "Sector 14, Sonipat",
            "latitude": 28.9931,
            "longitude": 77.0151,
            "max_distance_km": 25,
            "required_delivery_time": (now + timedelta(hours=4)).isoformat(),
        },
    )
    assert req_resp.status_code == 201
    don = _make_donation(client, donor["headers"], "Rice Bowl", "Vegetarian", qty_kg=10.0, hours=3)

    # Active match & available donation exist before expiry
    assert len(client.get("/api/donations/available", headers=ngo["headers"]).json()) == 1
    assert len(client.get("/api/matches", headers=ngo["headers"]).json()) == 1

    # Simulate deadline passing
    row = db_session.query(Donation).filter(Donation.id == don["id"]).one()
    row.safe_consumption_deadline = now - timedelta(minutes=5)
    db_session.commit()

    # After expiry, BOTH available feed AND matches exclude it
    assert client.get("/api/donations/available", headers=ngo["headers"]).json() == []
    assert client.get("/api/matches", headers=ngo["headers"]).json() == []

    # Verify rollback discards queued post-commit realtime events
    db_session.info.pop("_realtime_queue", None)
    realtime.emit_after_commit(db_session, "should_never_fire", target_roles=["ngo"])
    assert len(db_session.info.get("_realtime_queue", [])) == 1
    db_session.rollback()
    assert not db_session.info.get("_realtime_queue")


def test_101_donations_scale_without_truncation(client):
    donor = register_actor(client, role="donor", email="scale_d@example.org")
    ngo = register_actor(client, role="ngo", email="scale_n@example.org")

    for i in range(1, 101):
        _make_donation(client, donor["headers"], f"Surplus Item {i}", "Vegetarian", qty_kg=5.0)

    feed_100 = client.get("/api/donations/available", headers=ngo["headers"]).json()
    assert len(feed_100) == 100

    # Donation #101 becomes visible immediately
    don_101 = _make_donation(client, donor["headers"], "Surplus Item 101", "Cooked Meals", qty_kg=8.0)
    feed_101 = client.get("/api/donations/available", headers=ngo["headers"]).json()
    assert len(feed_101) == 101
    assert any(d["id"] == don_101["id"] for d in feed_101)


def test_simultaneous_double_acceptance_and_restart_persistence():
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tf:
        db_path = Path(tf.name)

    try:
        db_url = f"sqlite:///{db_path.as_posix()}"
        eng1 = create_db_engine(db_url)
        Base.metadata.create_all(bind=eng1)
        S1 = sessionmaker(bind=eng1, autocommit=False, autoflush=False, class_=Session)

        # Seed donor, 2 NGOs, 1 available donation
        with S1() as db:
            donor = User(email="cc_d@example.org", password_hash="x", role="donor", full_name="Donor", phone="+91 1", is_active=True)
            ngo1 = User(email="cc_n1@example.org", password_hash="x", role="ngo", full_name="NGO 1", phone="+91 2", is_active=True)
            ngo2 = User(email="cc_n2@example.org", password_hash="x", role="ngo", full_name="NGO 2", phone="+91 3", is_active=True)
            db.add_all([donor, ngo1, ngo2])
            db.flush()
            now = datetime.now(timezone.utc)
            don = Donation(
                donation_code="DON-CONC-0001",
                donor_id=donor.id,
                food_name="Concurrent Biryani",
                food_category="Vegetarian",
                food_description="Test race condition",
                available_quantity_kg=30.0,
                remaining_quantity_kg=30.0,
                preparation_date=now.strftime("%Y-%m-%d"),
                preparation_time="12:00",
                expiry_date=(now + timedelta(days=1)).strftime("%Y-%m-%d"),
                safe_consumption_deadline=now + timedelta(hours=8),
                food_condition="freshly_cooked",
                storage_condition="hot_held",
                estimated_people_served=90,
                pickup_location="Sonipat",
                complete_address="Sector 14, Sonipat",
                latitude=28.9931,
                longitude=77.0151,
                contact_number="+91 9000000000",
                is_safe_for_donation=True,
                status="available",
            )
            db.add(don)
            db.commit()
            don_id, ngo1_id, ngo2_id = don.id, ngo1.id, ngo2.id

        # Simultaneous accept from two independent DB sessions aligned on a barrier
        barrier = threading.Barrier(2)

        def _try_accept(ngo_id: int) -> int:
            with S1() as session:
                ngo = session.query(User).filter(User.id == ngo_id).one()
                barrier.wait(timeout=5)
                try:
                    atomic_accept_donation(
                        session,
                        donation_id=don_id,
                        ngo_user=ngo,
                        actor=ngo,
                        delivery_mode="self_pickup",
                    )
                    session.commit()
                    return 200
                except HTTPException as exc:
                    session.rollback()
                    return exc.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_try_accept, ngo1_id)
            f2 = pool.submit(_try_accept, ngo2_id)
            codes = sorted([f1.result(), f2.result()])

        assert codes == [200, 409], f"Expected [200, 409], got {codes}"

        # TEST 8: Simulate complete backend restart by disposing engine and re-opening from disk
        eng1.dispose()
        eng2 = create_db_engine(db_url)
        S2 = sessionmaker(bind=eng2, autocommit=False, autoflush=False, class_=Session)
        with S2() as db:
            saved_don = db.query(Donation).filter(Donation.id == don_id).one()
            assert saved_don.status == "pickup_scheduled"
            assert saved_don.accepted_ngo_id in {ngo1_id, ngo2_id}
            assert db.query(DeliveryAssignment).filter(DeliveryAssignment.donation_id == don_id).count() == 1
        eng2.dispose()
    finally:
        for suffix in ("", "-wal", "-shm"):
            Path(f"{db_path}{suffix}").unlink(missing_ok=True)
