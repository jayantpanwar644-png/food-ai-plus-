from datetime import datetime, timedelta, timezone

from conftest import register_actor


def test_transparent_5_factor_matching_engine(client):
    now = datetime.now(timezone.utc)
    donor = register_actor(client, role="donor", email="mdonor@example.org", lat=28.9931, lng=77.0151)
    ngo_near = register_actor(client, role="ngo", email="mngo1@example.org", lat=28.9985, lng=77.0320)
    ngo_far = register_actor(client, role="ngo", email="mngo2@example.org", lat=19.0760, lng=72.8777)  # Mumbai

    # Donation: Vegetable Pulao 50 kg in Sonipat
    d_veg = client.post(
        "/api/donations",
        headers=donor["headers"],
        json={
            "food_name": "Vegetable Pulao",
            "food_category": "Vegetarian",
            "food_description": "Warm vegetarian meals packed cleanly.",
            "available_quantity_kg": 50.0,
            "preparation_date": now.strftime("%Y-%m-%d"),
            "preparation_time": "12:00",
            "expiry_date": (now + timedelta(days=1)).strftime("%Y-%m-%d"),
            "safe_consumption_deadline": (now + timedelta(hours=10)).isoformat(),
            "food_condition": "freshly_cooked",
            "storage_condition": "hot_held",
            "estimated_people_served": 150,
            "pickup_location": "Sonipat",
            "complete_address": "Sector 14, Sonipat",
            "latitude": 28.9931,
            "longitude": 77.0151,
            "contact_number": "+91 9811001100",
        },
    ).json()

    # Non-veg donation in Sonipat (must NOT match strict Vegetarian req)
    d_nonveg = client.post(
        "/api/donations",
        headers=donor["headers"],
        json={
            "food_name": "Chicken Biryani",
            "food_category": "Non-Vegetarian",
            "food_description": "Spiced chicken biryani trays.",
            "available_quantity_kg": 40.0,
            "preparation_date": now.strftime("%Y-%m-%d"),
            "preparation_time": "12:00",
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
    ).json()

    # Nearby NGO requires Vegetarian meals 40 kg within 25 km
    req_near = client.post(
        "/api/requirements",
        headers=ngo_near["headers"],
        json={
            "required_food_name": "Vegetarian Meals",
            "food_category": "Vegetarian",
            "required_quantity_kg": 40.0,
            "people_to_feed": 120,
            "preferred_pickup_location": "Sonipat",
            "complete_address": "Model Town, Sonipat",
            "latitude": 28.9985,
            "longitude": 77.0320,
            "max_distance_km": 25.0,
            "required_delivery_time": (now + timedelta(hours=6)).isoformat(),
            "additional_requirements": "Strict vegetarian only",
        },
    )
    assert req_near.status_code == 201

    # Far NGO (Mumbai) requires Vegetarian meals within 25 km (must NOT match Sonipat)
    client.post(
        "/api/requirements",
        headers=ngo_far["headers"],
        json={
            "required_food_name": "Vegetarian Meals",
            "food_category": "Vegetarian",
            "required_quantity_kg": 40.0,
            "people_to_feed": 120,
            "preferred_pickup_location": "Mumbai",
            "complete_address": "Andheri, Mumbai",
            "latitude": 19.0760,
            "longitude": 72.8777,
            "max_distance_km": 25.0,
            "required_delivery_time": (now + timedelta(hours=6)).isoformat(),
        },
    )

    # Check eligible matches for nearby NGO
    matches = client.get("/api/matches", headers=ngo_near["headers"]).json()
    assert len(matches) == 1
    m = matches[0]
    assert m["donation_id"] == d_veg["id"]
    assert m["is_eligible"] is True
    assert m["category_score"] == 100.0
    assert m["quantity_score"] == 100.0  # 50/40 = 1.25 (exact ideal top boundary)
    assert m["distance_km"] < 3.0
    assert m["overall_score"] >= 90.0
    assert m["match_label"] == "Excellent Match"
    assert m["score_breakdown"]["weights"]["category"] == 0.25

    # Verify determinism: recalculating produces the EXACT same score
    recalc = client.post("/api/matches/recalculate", headers=ngo_near["headers"])
    assert recalc.status_code == 200
    matches_again = client.get("/api/matches", headers=ngo_near["headers"]).json()
    assert matches_again[0]["overall_score"] == m["overall_score"]

    # Non-veg donation must be ineligible for strict veg requirement
    all_matches = client.get(
        "/api/matches", params={"include_ineligible": True}, headers=ngo_near["headers"]
    ).json()
    nonveg_match = [x for x in all_matches if x["donation_id"] == d_nonveg["id"]][0]
    assert nonveg_match["is_eligible"] is False
    assert nonveg_match["overall_score"] == 0.0

    # Far NGO gets zero eligible matches
    assert client.get("/api/matches", headers=ngo_far["headers"]).json() == []

    # NGO can dismiss/reject a match
    rej = client.put(f"/api/matches/{m['id']}/reject", headers=ngo_near["headers"])
    assert rej.status_code == 200
    assert client.get("/api/matches", headers=ngo_near["headers"]).json() == []
