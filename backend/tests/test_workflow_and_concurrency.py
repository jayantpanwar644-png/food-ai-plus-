from datetime import datetime, timedelta, timezone

from conftest import register_actor


def _create_sample_donation(client, donor_headers):
    now = datetime.now(timezone.utc)
    r = client.post(
        "/api/donations",
        headers=donor_headers,
        json={
            "food_name": "Fresh Khichdi & Salad",
            "food_category": "Vegetarian",
            "food_description": "Packed hot vegetarian khichdi for community dinner.",
            "available_quantity_kg": 40.0,
            "preparation_date": now.strftime("%Y-%m-%d"),
            "preparation_time": "13:00",
            "expiry_date": (now + timedelta(days=1)).strftime("%Y-%m-%d"),
            "safe_consumption_deadline": (now + timedelta(hours=8)).isoformat(),
            "food_condition": "freshly_cooked",
            "storage_condition": "hot_held",
            "estimated_people_served": 120,
            "pickup_location": "Sonipat",
            "complete_address": "Sector 14, Sonipat",
            "latitude": 28.9931,
            "longitude": 77.0151,
            "contact_number": "+91 9811001100",
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_duplicate_acceptance_prevention_direct(client):
    donor = register_actor(client, role="donor", email="wdonor@example.org")
    ngo1 = register_actor(client, role="ngo", email="wngo1@example.org")
    ngo2 = register_actor(client, role="ngo", email="wngo2@example.org")

    donation = _create_sample_donation(client, donor["headers"])

    # First NGO accepts successfully
    first = client.post(f"/api/donations/{donation['id']}/accept", headers=ngo1["headers"])
    assert first.status_code == 200
    assert first.json()["status"] == "accepted"
    assert first.json()["accepted_ngo_id"] == ngo1["user"]["id"]

    # Second NGO MUST be blocked with 409 Conflict
    second = client.post(f"/api/donations/{donation['id']}/accept", headers=ngo2["headers"])
    assert second.status_code == 409


def test_complete_end_to_end_request_to_delivery_workflow(client):
    donor = register_actor(client, role="donor", email="fdonor@example.org")
    ngo1 = register_actor(client, role="ngo", email="fngo1@example.org")
    ngo2 = register_actor(client, role="ngo", email="fngo2@example.org")
    driver1 = register_actor(client, role="delivery", email="fdrv1@example.org", vehicle_number="HR-10-AA-0001")
    driver2 = register_actor(client, role="delivery", email="fdrv2@example.org", vehicle_number="HR-10-AA-0002")

    donation = _create_sample_donation(client, donor["headers"])

    # Both NGOs submit requests
    req1 = client.post(
        "/api/requests",
        headers=ngo1["headers"],
        json={"donation_id": donation["id"], "requested_quantity_kg": 40.0, "message": "Can pick up immediately."},
    )
    req2 = client.post(
        "/api/requests",
        headers=ngo2["headers"],
        json={"donation_id": donation["id"], "requested_quantity_kg": 35.0, "message": "We need meals tonight."},
    )
    assert req1.status_code == 201 and req2.status_code == 201

    # Donor accepts req1 -> req2 MUST automatically become rejected
    acc = client.put(f"/api/requests/{req1.json()['id']}/accept", headers=donor["headers"])
    assert acc.status_code == 200
    assert acc.json()["status"] == "accepted"

    # Trying to accept req2 MUST fail with 409
    acc2 = client.put(f"/api/requests/{req2.json()['id']}/accept", headers=donor["headers"])
    assert acc2.status_code == 409

    ngo2_reqs = client.get("/api/requests", headers=ngo2["headers"]).json()
    assert ngo2_reqs[0]["status"] == "rejected"

    # Delivery partner sees available delivery job
    open_jobs = client.get("/api/deliveries/available", headers=driver1["headers"]).json()
    assert len(open_jobs) == 1
    assert open_jobs[0]["donation_id"] == donation["id"]

    # Driver 1 claims job -> Driver 2 blocked with 409
    claim1 = client.post(f"/api/tracking/{donation['id']}/claim", headers=driver1["headers"])
    assert claim1.status_code == 200
    assert claim1.json()["current_status"] == "Pickup Scheduled"
    assert client.post(f"/api/tracking/{donation['id']}/claim", headers=driver2["headers"]).status_code == 409

    # Donor cannot mark food collected; Driver 2 cannot advance Driver 1's job
    assert (
        client.put(
            f"/api/tracking/{donation['id']}/status",
            headers=donor["headers"],
            json={"status": "Food Collected"},
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/tracking/{donation['id']}/status",
            headers=driver2["headers"],
            json={"status": "Food Collected"},
        ).status_code
        == 403
    )

    # Skipping stage is rejected
    assert (
        client.put(
            f"/api/tracking/{donation['id']}/status",
            headers=driver1["headers"],
            json={"status": "Food Delivered"},
        ).status_code
        == 400
    )

    # Proper sequential delivery workflow
    s1 = client.put(
        f"/api/tracking/{donation['id']}/status",
        headers=driver1["headers"],
        json={"status": "Food Collected", "notes": "Sealed hot trays verified."},
    )
    assert s1.status_code == 200
    assert s1.json()["collected_at"] is not None

    s2 = client.put(
        f"/api/tracking/{donation['id']}/status",
        headers=driver1["headers"],
        json={"status": "Food Delivered", "notes": "Handed to shelter supervisor."},
    )
    assert s2.status_code == 200
    assert s2.json()["delivered_at"] is not None

    # NGO confirms Donation Completed
    s3 = client.put(
        f"/api/tracking/{donation['id']}/status",
        headers=ngo1["headers"],
        json={"status": "Donation Completed", "notes": "All 120 meals received safely."},
    )
    assert s3.status_code == 200
    rec = s3.json()
    assert rec["current_status"] == "Donation Completed"
    assert len(rec["history"]) == 6

    # Dashboards & public telemetry reflect real DB state
    pub = client.get("/api/dashboard/public").json()
    assert pub["completed_donations_count"] == 1
    assert pub["total_food_saved_kg"] == 40.0
    assert pub["total_meals_served"] == 120

    donor_dash = client.get("/api/dashboard/donor", headers=donor["headers"]).json()
    assert donor_dash["completed_donations"] == 1
    ngo_dash = client.get("/api/dashboard/ngo", headers=ngo1["headers"]).json()
    assert ngo_dash["total_food_received_kg"] == 40.0
    drv_dash = client.get("/api/dashboard/delivery", headers=driver1["headers"]).json()
    assert drv_dash["total_deliveries_completed"] == 1
    assert drv_dash["total_kg_delivered"] == 40.0

    # Notifications were generated and can be marked read
    notifs = client.get("/api/notifications", headers=donor["headers"]).json()
    assert notifs["unread_count"] > 0
    mark_all = client.put("/api/notifications/read-all", headers=donor["headers"])
    assert mark_all.status_code == 200
    assert client.get("/api/notifications", headers=donor["headers"]).json()["unread_count"] == 0
