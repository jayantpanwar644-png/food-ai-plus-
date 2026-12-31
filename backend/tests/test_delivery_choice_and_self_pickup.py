from datetime import datetime, timedelta, timezone

from conftest import register_actor


def _create_donation(client, donor_headers, address="House 42, Model Town, Sonipat", phone="+91 9811223344"):
    now = datetime.now(timezone.utc)
    r = client.post(
        "/api/donations",
        headers=donor_headers,
        json={
            "food_name": "Fresh Dal & Rice",
            "food_category": "Vegetarian",
            "food_description": "Freshly cooked lunch trays packed hot.",
            "available_quantity_kg": 25.0,
            "preparation_date": now.strftime("%Y-%m-%d"),
            "preparation_time": "12:00",
            "expiry_date": (now + timedelta(days=1)).strftime("%Y-%m-%d"),
            "safe_consumption_deadline": (now + timedelta(hours=8)).isoformat(),
            "food_condition": "freshly_cooked",
            "storage_condition": "hot_held",
            "estimated_people_served": 75,
            "pickup_location": "Sonipat",
            "complete_address": address,
            "latitude": 28.9931,
            "longitude": 77.0151,
            "contact_number": phone,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_no_delivery_partner_self_pickup_workflow(client):
    donor = register_actor(
        client,
        role="donor",
        email="sp_donor@example.org",
        org_name="Green Leaf Kitchen",
        address="House 42, Model Town, Sonipat",
    )
    ngo = register_actor(client, role="ngo", email="sp_ngo@example.org", org_name="Hope Foundation")
    donation = _create_donation(client, donor["headers"])

    # Zero delivery partners registered -> both endpoints return real empty list
    assert client.get("/api/tracking/partners", headers=ngo["headers"]).json() == []
    assert (
        client.get(f"/api/deliveries/partners?donation_id={donation['id']}", headers=ngo["headers"]).json()
        == []
    )

    # NGO confirms order using receiver self-pickup
    acc = client.post(
        f"/api/donations/{donation['id']}/accept",
        headers=ngo["headers"],
        json={"delivery_mode": "self_pickup", "notes": "Will pick up in NGO van."},
    )
    assert acc.status_code == 200, acc.text
    assert acc.json()["status"] == "pickup_scheduled"

    # Tracking reflects self_pickup and real donor address & phone
    track = client.get(f"/api/tracking/{donation['id']}", headers=ngo["headers"]).json()
    assert track["delivery_mode"] == "self_pickup"
    assert track["delivery_partner_id"] is None
    assert track["current_status"] == "Pickup Scheduled"
    assert track["donor_address"] == "House 42, Model Town, Sonipat"
    assert track["donor_phone"] == "+91 9811223344"

    # NGO notification includes donor's real pickup address and contact number
    ngo_notifs = client.get("/api/notifications", headers=ngo["headers"]).json()["items"]
    assert any(
        "House 42, Model Town, Sonipat" in n["message"] and "+91 9811223344" in n["message"]
        for n in ngo_notifs
    )

    # Delivery partner registering later must NOT see or claim this self-pickup order
    driver = register_actor(
        client,
        role="delivery",
        email="sp_driver@example.org",
        full_name="Late Driver",
        vehicle_number="HR-10-ZZ-9999",
    )
    assert client.get("/api/deliveries/available", headers=driver["headers"]).json() == []
    assert client.get("/api/tracking", headers=driver["headers"]).json() == []
    assert client.get(f"/api/tracking/{donation['id']}", headers=driver["headers"]).status_code == 403
    assert client.post(f"/api/tracking/{donation['id']}/claim", headers=driver["headers"]).status_code == 409

    # Receiving NGO can advance self-pickup through Food Collected -> Food Delivered -> Donation Completed
    for stage in ("Food Collected", "Food Delivered", "Donation Completed"):
        upd = client.put(
            f"/api/tracking/{donation['id']}/status",
            headers=ngo["headers"],
            json={"status": stage, "notes": f"Self-pickup stage: {stage}"},
        )
        assert upd.status_code == 200, upd.text
        assert upd.json()["current_status"] == stage


def test_assign_real_delivery_partner_and_switch_method(client):
    donor = register_actor(client, role="donor", email="dp_donor@example.org", org_name="City Bakery")
    ngo = register_actor(client, role="ngo", email="dp_ngo@example.org", org_name="Care Trust")
    driver = register_actor(
        client,
        role="delivery",
        email="dp_driver@example.org",
        full_name="Real Courier",
        lat=29.01,
        lng=77.02,
        vehicle_number="HR-10-AB-1234",
    )
    donation = _create_donation(client, donor["headers"])

    # Partner endpoint lists the real registered partner with Haversine distance
    partners = client.get(f"/api/tracking/partners?donation_id={donation['id']}", headers=ngo["headers"]).json()
    assert len(partners) == 1
    assert partners[0]["id"] == driver["user"]["id"]
    assert partners[0]["full_name"] == "Real Courier"
    assert partners[0]["distance_km"] is not None

    # Invalid / non-delivery user ID must be rejected
    bad = client.post(
        f"/api/donations/{donation['id']}/accept",
        headers=ngo["headers"],
        json={"delivery_mode": "partner", "delivery_partner_id": donor["user"]["id"]},
    )
    assert bad.status_code == 400

    # Accept and assign the real delivery partner immediately
    acc = client.post(
        f"/api/donations/{donation['id']}/accept",
        headers=ngo["headers"],
        json={"delivery_mode": "partner", "delivery_partner_id": driver["user"]["id"]},
    )
    assert acc.status_code == 200, acc.text

    track = client.get(f"/api/tracking/{donation['id']}", headers=ngo["headers"]).json()
    assert track["delivery_mode"] == "partner"
    assert track["delivery_partner_id"] == driver["user"]["id"]
    assert track["current_status"] == "Pickup Scheduled"
    assert track["volunteer_name"] == "Real Courier"

    # Driver received assignment notification and sees it only under assigned (not open pool)
    assert client.get("/api/deliveries/available", headers=driver["headers"]).json() == []
    driver_notifs = client.get("/api/notifications", headers=driver["headers"]).json()["items"]
    assert any("Assigned to You" in n["title"] for n in driver_notifs)

    # Driver shares GPS, then NGO switches to self_pickup -> stale GPS cleared & previous driver notified
    loc = client.put(
        f"/api/tracking/{donation['id']}/location",
        headers=driver["headers"],
        json={"latitude": 29.0, "longitude": 77.01, "speed_kmh": 28.0},
    )
    assert loc.status_code == 200, loc.text
    assert loc.json()["driver_latitude"] == 29.0

    switched = client.put(
        f"/api/tracking/{donation['id']}/delivery-method",
        headers=ngo["headers"],
        json={"delivery_mode": "self_pickup"},
    )
    assert switched.status_code == 200, switched.text
    assert switched.json()["delivery_mode"] == "self_pickup"
    assert switched.json()["delivery_partner_id"] is None
    assert switched.json()["driver_latitude"] is None

    # Switch back to the registered delivery partner via /api/deliveries/{id}/delivery-method alias
    reassigned = client.put(
        f"/api/deliveries/{donation['id']}/delivery-method",
        headers=donor["headers"],
        json={"delivery_mode": "partner", "delivery_partner_id": driver["user"]["id"]},
    )
    assert reassigned.status_code == 200, reassigned.text
    assert reassigned.json()["delivery_mode"] == "partner"
    assert reassigned.json()["delivery_partner_id"] == driver["user"]["id"]

    # After Food Collected, changing delivery method is blocked
    collected = client.put(
        f"/api/tracking/{donation['id']}/status",
        headers=driver["headers"],
        json={"status": "Food Collected"},
    )
    assert collected.status_code == 200
    blocked = client.put(
        f"/api/tracking/{donation['id']}/delivery-method",
        headers=ngo["headers"],
        json={"delivery_mode": "self_pickup"},
    )
    assert blocked.status_code == 400
