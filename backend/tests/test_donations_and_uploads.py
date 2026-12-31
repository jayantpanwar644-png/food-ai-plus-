from datetime import datetime, timedelta, timezone
from io import BytesIO

from PIL import Image

from conftest import register_actor


def _valid_donation_payload(**overrides):
    now = datetime.now(timezone.utc)
    base = {
        "food_name": "Vegetable Pulao",
        "food_category": "Vegetarian",
        "food_description": "Freshly cooked vegetable pulao in sealed steel trays.",
        "available_quantity_kg": 50.0,
        "preparation_date": now.strftime("%Y-%m-%d"),
        "preparation_time": "12:00",
        "expiry_date": (now + timedelta(days=1)).strftime("%Y-%m-%d"),
        "safe_consumption_deadline": (now + timedelta(hours=8)).isoformat(),
        "food_condition": "freshly_cooked",
        "storage_condition": "hot_held",
        "estimated_people_served": 150,
        "pickup_location": "Sonipat",
        "complete_address": "Sector 14 Main Market, Sonipat",
        "latitude": 28.9931,
        "longitude": 77.0151,
        "contact_number": "+91 9811011001",
    }
    base.update(overrides)
    return base


def _make_png_bytes() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (64, 64), color=(242, 107, 39)).save(buf, format="PNG")
    return buf.getvalue()


def test_donation_crud_safety_and_uploads(client):
    donor1 = register_actor(client, role="donor", email="d1@example.org")
    donor2 = register_actor(client, role="donor", email="d2@example.org")

    # Safety rules reject unsafe/spoiled/improper/expired food
    unsafe = client.post(
        "/api/donations",
        headers=donor1["headers"],
        json=_valid_donation_payload(food_condition="spoiled"),
    )
    assert unsafe.status_code == 400

    improper = client.post(
        "/api/donations",
        headers=donor1["headers"],
        json=_valid_donation_payload(storage_condition="improper"),
    )
    assert improper.status_code == 400

    expired = client.post(
        "/api/donations",
        headers=donor1["headers"],
        json=_valid_donation_payload(
            safe_consumption_deadline=(datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        ),
    )
    assert expired.status_code == 400

    # Valid donation succeeds
    created = client.post("/api/donations", headers=donor1["headers"], json=_valid_donation_payload())
    assert created.status_code == 201, created.text
    d = created.json()
    assert d["status"] == "available"
    assert d["is_safe_for_donation"] is True
    assert d["donation_code"].startswith("DON-")

    # Another donor cannot view or edit donor1's donation
    assert client.get(f"/api/donations/{d['id']}", headers=donor2["headers"]).status_code == 403
    assert client.put(f"/api/donations/{d['id']}", headers=donor2["headers"], json={"food_name": "Hack"}).status_code == 403

    # Upload valid PNG image
    png = _make_png_bytes()
    up_ok = client.post(
        f"/api/donations/{d['id']}/images",
        headers=donor1["headers"],
        files=[("files", ("pulao.png", png, "image/png"))],
    )
    assert up_ok.status_code == 201, up_ok.text
    assert up_ok.json()[0]["file_url"].startswith("/uploads/")
    assert up_ok.json()[0]["is_primary"] is True

    # Reject disguised non-image file
    up_bad = client.post(
        f"/api/donations/{d['id']}/images",
        headers=donor1["headers"],
        files=[("files", ("evil.png", b"not really an image <script>alert(1)</script>", "image/png"))],
    )
    assert up_bad.status_code == 400

    # Reject disallowed extension
    up_ext = client.post(
        f"/api/donations/{d['id']}/images",
        headers=donor1["headers"],
        files=[("files", ("shell.svg", b"<svg></svg>", "image/svg+xml"))],
    )
    assert up_ext.status_code == 400

    # Edit donation
    edited = client.put(
        f"/api/donations/{d['id']}",
        headers=donor1["headers"],
        json={"food_name": "Special Vegetable Pulao", "available_quantity_kg": 45.0},
    )
    assert edited.status_code == 200
    assert edited.json()["food_name"] == "Special Vegetable Pulao"
    assert edited.json()["remaining_quantity_kg"] == 45.0

    # Cancel donation preserves record
    cancelled = client.post(
        f"/api/donations/{d['id']}/cancel",
        headers=donor1["headers"],
        json={"reason": "Kitchen event cancelled."},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert cancelled.json()["is_safe_for_donation"] is False

    # Delete cancelled donation
    deleted = client.delete(f"/api/donations/{d['id']}", headers=donor1["headers"])
    assert deleted.status_code == 200
    assert client.get(f"/api/donations/{d['id']}", headers=donor1["headers"]).status_code == 404
