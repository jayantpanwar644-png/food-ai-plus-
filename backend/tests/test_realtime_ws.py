from datetime import datetime, timedelta, timezone

from starlette.websockets import WebSocketDisconnect

from conftest import register_actor


def test_websocket_auth_and_public_featured_match(client):
    # Clean database has zero demo data and featured_match is None
    empty_pub = client.get("/api/dashboard/public").json()
    assert empty_pub["total_donations_count"] == 0
    assert empty_pub["featured_match"] is None

    # Public WS connects and replies pong
    with client.websocket_connect("/api/ws/public") as ws:
        hello = ws.receive_json()
        assert hello == {"event": "connected", "data": {"scope": "public"}}
        ws.send_text("ping")
        assert ws.receive_json() == {"event": "pong", "data": {}}

    # Authenticated WS rejects invalid token
    try:
        with client.websocket_connect("/api/ws?token=invalid.jwt.token") as ws:
            ws.receive_text()
        assert False, "Expected invalid WebSocket token to be rejected"
    except WebSocketDisconnect as exc:
        assert exc.code == 1008

    # Register real users & create matching records -> featured_match populates from real DB
    donor = register_actor(client, role="donor", email="rt_donor@example.org", lat=28.9931, lng=77.0151)
    ngo = register_actor(client, role="ngo", email="rt_ngo@example.org", lat=28.9985, lng=77.0320)

    with client.websocket_connect(f"/api/ws?token={ngo['token']}") as ws:
        hello = ws.receive_json()
        assert hello["event"] == "connected"
        assert hello["data"]["role"] == "ngo"
        ws.send_text("ping")
        assert ws.receive_json()["event"] == "pong"

    now = datetime.now(timezone.utc)
    client.post(
        "/api/donations",
        headers=donor["headers"],
        json={
            "food_name": "Fresh Dal Roti",
            "food_category": "Vegetarian",
            "food_description": "Hot packed vegetarian meals.",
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
            "contact_number": "+91 9811001100",
        },
    )
    client.post(
        "/api/requirements",
        headers=ngo["headers"],
        json={
            "required_food_name": "Vegetarian Dinner",
            "food_category": "Vegetarian",
            "required_quantity_kg": 25.0,
            "people_to_feed": 80,
            "preferred_pickup_location": "Sonipat",
            "complete_address": "Model Town, Sonipat",
            "latitude": 28.9985,
            "longitude": 77.0320,
            "max_distance_km": 20.0,
            "required_delivery_time": (now + timedelta(hours=5)).isoformat(),
        },
    )

    pub = client.get("/api/dashboard/public").json()
    assert pub["featured_match"] is not None
    assert pub["featured_match"]["food_category"] == "Vegetarian"
    assert pub["featured_match"]["quantity_kg"] == 30.0
    # Zero PII leaked in public featured_match
    assert "donor" not in pub["featured_match"]
    assert "email" not in pub["featured_match"]
    assert "contact_number" not in pub["featured_match"]
