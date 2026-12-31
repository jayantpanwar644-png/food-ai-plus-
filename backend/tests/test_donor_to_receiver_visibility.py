from datetime import datetime, timedelta, timezone
from io import BytesIO

from PIL import Image

from conftest import login_actor, register_actor


def _donation_payload(name: str, qty: float = 30.0, **overrides):
    now = datetime.now(timezone.utc)
    payload = {
        "food_name": name,
        "food_category": "Vegetarian",
        "food_description": f"Freshly prepared {name} ready for distribution.",
        "available_quantity_kg": qty,
        "preparation_date": now.strftime("%Y-%m-%d"),
        "preparation_time": "12:00",
        "expiry_date": (now + timedelta(days=1)).strftime("%Y-%m-%d"),
        "safe_consumption_deadline": (now + timedelta(hours=8)).isoformat(),
        "food_condition": "freshly_cooked",
        "storage_condition": "hot_held",
        "estimated_people_served": int(qty * 3),
        "pickup_location": "Model Town",
        "complete_address": "Main Market Building 4",
        "latitude": 28.9931,
        "longitude": 77.0151,
        "contact_number": "+91 9000011111",
    }
    payload.update(overrides)
    return payload


def _png_bytes() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (32, 32), color=(16, 185, 129)).save(buf, format="PNG")
    return buf.getvalue()


def test_scenarios_1_to_4_donor_to_receiver_visibility(client):
    # Scenario 1: Account A (Donor) uploads donation with image; Account B (NGO, NO requirement) sees it immediately
    donor_a = register_actor(
        client, role="donor", email="donor_a@example.org", org_name="Donor A Kitchen"
    )
    ngo_b = register_actor(
        client, role="ngo", email="ngo_b@example.org", org_name="Receiver B Shelter"
    )

    d_a_resp = client.post(
        "/api/donations",
        headers=donor_a["headers"],
        json=_donation_payload("Matar Paneer", qty=25.0),
    )
    assert d_a_resp.status_code == 201, d_a_resp.text
    d_a = d_a_resp.json()

    up = client.post(
        f"/api/donations/{d_a['id']}/images",
        headers=donor_a["headers"],
        files=[("files", ("paneer.png", _png_bytes(), "image/png"))],
    )
    assert up.status_code == 201, up.text

    # Logout Donor A and login Receiver B separately
    assert client.post("/api/auth/logout", headers=donor_a["headers"]).status_code == 200
    ngo_b_session = login_actor(client, "ngo_b@example.org", "StrongPass123!")

    # Receiver B sees Donor A's donation on both /donations/available and /donations?status=available
    avail = client.get("/api/donations/available", headers=ngo_b_session["headers"]).json()
    assert len(avail) == 1
    item = avail[0]
    assert item["id"] == d_a["id"]
    assert item["food_name"] == "Matar Paneer"
    assert item["remaining_quantity_kg"] == 25.0
    assert item["donor_summary"]["organization_name"] == "Donor A Kitchen"
    assert len(item["images"]) == 1
    assert item["status"] == "available"

    # Receiver B also got notified even without having posted a requirement
    notifs = client.get("/api/notifications", headers=ngo_b_session["headers"]).json()
    assert notifs["unread_count"] >= 1
    assert any("Matar Paneer" in n["message"] for n in notifs["items"])

    # Scenario 2: Multiple donors create donations; cancelled donation is hidden from Receiver B
    donor_c = register_actor(
        client, role="donor", email="donor_c@example.org", org_name="Donor C Bakery"
    )
    d_c = client.post(
        "/api/donations",
        headers=donor_c["headers"],
        json=_donation_payload("Whole Wheat Loaves", qty=12.0, food_category="Bakery"),
    ).json()
    d_cancelled = client.post(
        "/api/donations",
        headers=donor_c["headers"],
        json=_donation_payload("Cancelled Dish", qty=10.0),
    ).json()
    assert (
        client.post(
            f"/api/donations/{d_cancelled['id']}/cancel",
            headers=donor_c["headers"],
            json={"reason": "No longer available."},
        ).status_code
        == 200
    )

    avail_multi = client.get("/api/donations/available", headers=ngo_b_session["headers"]).json()
    ids_visible = {x["id"] for x in avail_multi}
    assert ids_visible == {d_a["id"], d_c["id"]}
    assert d_cancelled["id"] not in ids_visible

    # Scenario 3: Receiver B accepts Donor A's donation -> hidden from Receiver D & locked
    ngo_d = register_actor(
        client, role="ngo", email="ngo_d@example.org", org_name="Receiver D Trust"
    )
    accepted = client.post(
        f"/api/donations/{d_a['id']}/accept",
        headers=ngo_b_session["headers"],
        json={"notes": "Picking up soon."},
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"
    assert accepted.json()["accepted_ngo_id"] == ngo_b["user"]["id"]

    # Other receiver D no longer sees Donor A's accepted donation as available
    avail_d = client.get("/api/donations/available", headers=ngo_d["headers"]).json()
    assert {x["id"] for x in avail_d} == {d_c["id"]}
    # And cannot accept it (409 Conflict)
    assert (
        client.post(f"/api/donations/{d_a['id']}/accept", headers=ngo_d["headers"]).status_code
        == 409
    )

    # Scenario 4: Logout and log back in as both Donor A and Receiver B -> data persisted
    assert client.post("/api/auth/logout", headers=ngo_b_session["headers"]).status_code == 200
    donor_a_again = login_actor(client, "donor_a@example.org", "StrongPass123!")
    ngo_b_again = login_actor(client, "ngo_b@example.org", "StrongPass123!")

    donor_a_list = client.get("/api/donations", headers=donor_a_again["headers"]).json()
    assert len(donor_a_list) == 1
    assert donor_a_list[0]["status"] == "accepted"
    assert donor_a_list[0]["accepted_ngo_id"] == ngo_b["user"]["id"]

    ngo_b_list = client.get("/api/donations", headers=ngo_b_again["headers"]).json()
    accepted_by_b = [x for x in ngo_b_list if x["id"] == d_a["id"]]
    assert len(accepted_by_b) == 1
    assert accepted_by_b[0]["status"] == "accepted"
