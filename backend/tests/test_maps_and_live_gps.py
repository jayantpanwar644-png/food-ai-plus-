from datetime import datetime, timedelta, timezone

from conftest import register_actor


def test_live_driver_gps_tracking_and_permissions(client):
    donor = register_actor(client, role="donor", email="gps_d@example.org", lat=28.9931, lng=77.0151)
    ngo = register_actor(client, role="ngo", email="gps_n@example.org", lat=28.9985, lng=77.0320)
    driver1 = register_actor(
        client, role="delivery", email="gps_v1@example.org", vehicle_number="HR-10-GP-1111"
    )
    driver2 = register_actor(
        client, role="delivery", email="gps_v2@example.org", vehicle_number="HR-10-GP-2222"
    )

    now = datetime.now(timezone.utc)
    donation = client.post(
        "/api/donations",
        headers=donor["headers"],
        json={
            "food_name": "Fresh Meal Trays",
            "food_category": "Vegetarian",
            "food_description": "Sealed vegetarian meal trays.",
            "available_quantity_kg": 30.0,
            "preparation_date": now.strftime("%Y-%m-%d"),
            "preparation_time": "12:00",
            "expiry_date": (now + timedelta(days=1)).strftime("%Y-%m-%d"),
            "safe_consumption_deadline": (now + timedelta(hours=8)).isoformat(),
            "food_condition": "freshly_cooked",
            "storage_condition": "hot_held",
            "estimated_people_served": 90,
            "pickup_location": "Sonipat",
            "complete_address": "Sector 14, Sonipat",
            "latitude": 28.9931,
            "longitude": 77.0151,
            "contact_number": "+91 9000012345",
        },
    ).json()

    assert client.post(f"/api/donations/{donation['id']}/accept", headers=ngo["headers"]).status_code == 200
    assert client.post(f"/api/tracking/{donation['id']}/claim", headers=driver1["headers"]).status_code == 200

    # Unauthorized users cannot push live driver GPS
    assert (
        client.put(
            f"/api/tracking/{donation['id']}/location",
            headers=donor["headers"],
            json={"latitude": 28.995, "longitude": 77.02},
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/tracking/{donation['id']}/location",
            headers=driver2["headers"],
            json={"latitude": 28.995, "longitude": 77.02},
        ).status_code
        == 403
    )

    # Assigned driver updates live GPS
    upd = client.put(
        f"/api/tracking/{donation['id']}/location",
        headers=driver1["headers"],
        json={"latitude": 28.9942, "longitude": 77.0189, "speed_kmh": 28.4},
    )
    assert upd.status_code == 200, upd.text
    rec = upd.json()
    assert rec["driver_latitude"] == 28.9942
    assert rec["driver_longitude"] == 77.0189
    assert rec["driver_speed_kmh"] == 28.4
    assert rec["driver_location_updated_at"] is not None

    # Donor and NGO both read the exact real persisted GPS position
    for viewer in (donor, ngo):
        seen = client.get(f"/api/tracking/{donation['id']}", headers=viewer["headers"]).json()
        assert seen["driver_latitude"] == 28.9942
        assert seen["driver_longitude"] == 77.0189

    # Real geocoding & routing endpoints return valid structured responses
    route = client.get(
        "/api/geo/route",
        params={"from_lat": 28.9931, "from_lng": 77.0151, "to_lat": 28.9985, "to_lng": 77.0320},
    )
    assert route.status_code == 200, route.text
    r_data = route.json()
    assert r_data["distance_km"] > 0
    assert r_data["duration_minutes"] > 0
    assert len(r_data["coordinates"]) >= 2
    assert r_data["source"] in {"osrm", "straight_line_fallback"}
