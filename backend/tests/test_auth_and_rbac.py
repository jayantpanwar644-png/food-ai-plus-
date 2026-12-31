from conftest import login_actor, register_actor


def test_registration_login_logout_and_password_reset(client):
    # Register donor
    donor = register_actor(
        client, role="donor", email="donor1@example.org", org_name="Spice Garden"
    )
    assert donor["user"]["role"] == "donor"
    assert donor["user"]["donor_profile"]["organization_name"] == "Spice Garden"

    # Duplicate email prevented (case-insensitive)
    dup = client.post(
        "/api/auth/register",
        json={
            "role": "ngo",
            "full_name": "Dup",
            "email": "DONOR1@EXAMPLE.ORG",
            "phone": "+91 9811111111",
            "password": "StrongPass123!",
            "organization_name": "Dup NGO",
            "address": "Main St",
            "city": "Sonipat",
        },
    )
    assert dup.status_code == 409

    # Self-registering as admin is forbidden
    admin_reg = client.post(
        "/api/auth/register",
        json={
            "role": "admin",
            "full_name": "Evil",
            "email": "evil@example.org",
            "phone": "+91 9811111111",
            "password": "StrongPass123!",
            "address": "Main St",
            "city": "Sonipat",
        },
    )
    assert admin_reg.status_code == 422

    # Weak password rejected
    weak = client.post(
        "/api/auth/register",
        json={
            "role": "donor",
            "full_name": "Weak",
            "email": "weak@example.org",
            "phone": "+91 9811111111",
            "password": "short",
            "address": "Main St",
            "city": "Sonipat",
        },
    )
    assert weak.status_code == 422

    # Login with correct credentials
    logged = login_actor(client, "donor1@example.org", "StrongPass123!")
    assert client.get("/api/auth/me", headers=logged["headers"]).status_code == 200

    # Login with incorrect credentials
    bad = client.post("/api/auth/login", json={"email": "donor1@example.org", "password": "WrongPassword1!"})
    assert bad.status_code == 401

    # Profile update
    upd = client.put(
        "/api/auth/profile",
        headers=logged["headers"],
        json={"full_name": "Rajesh Updated", "organization_name": "Spice Garden Banquet"},
    )
    assert upd.status_code == 200
    assert upd.json()["full_name"] == "Rajesh Updated"
    assert upd.json()["donor_profile"]["organization_name"] == "Spice Garden Banquet"

    # Logout revokes JWT server-side
    out = client.post("/api/auth/logout", headers=logged["headers"])
    assert out.status_code == 200
    assert client.get("/api/auth/me", headers=logged["headers"]).status_code == 401

    # Password reset flow
    forgot = client.post("/api/auth/forgot-password", json={"email": "donor1@example.org"})
    assert forgot.status_code == 200
    reset_token = forgot.json()["reset_token"]
    assert reset_token

    reset = client.post(
        "/api/auth/reset-password",
        json={"token": reset_token, "new_password": "NewStrongPass99!"},
    )
    assert reset.status_code == 200
    # Old password fails, new password succeeds
    assert client.post("/api/auth/login", json={"email": "donor1@example.org", "password": "StrongPass123!"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "donor1@example.org", "password": "NewStrongPass99!"}).status_code == 200


def test_role_based_access_control(client, admin_user):
    donor = register_actor(client, role="donor", email="d@example.org")
    ngo = register_actor(client, role="ngo", email="n@example.org")
    driver = register_actor(client, role="delivery", email="v@example.org")
    admin = login_actor(client, admin_user.email, "AdminPass123!")

    # Unauthenticated blocked
    assert client.get("/api/donations").status_code == 401
    assert client.get("/api/admin/overview").status_code == 401

    # Normal users blocked from admin endpoints
    for actor in (donor, ngo, driver):
        assert client.get("/api/admin/overview", headers=actor["headers"]).status_code == 403
        assert client.get("/api/admin/users", headers=actor["headers"]).status_code == 403
        assert client.get("/api/users", headers=actor["headers"]).status_code == 403

    # Admin allowed
    assert client.get("/api/admin/overview", headers=admin["headers"]).status_code == 200

    # Cross-role restrictions
    assert client.post("/api/donations", headers=ngo["headers"], json={}).status_code == 403
    assert client.post("/api/donations", headers=driver["headers"], json={}).status_code == 403
    assert client.post("/api/requirements", headers=donor["headers"], json={}).status_code == 403
    assert client.get("/api/requirements", headers=driver["headers"]).status_code == 403
    assert client.get("/api/dashboard/donor", headers=ngo["headers"]).status_code == 403
    assert client.get("/api/dashboard/ngo", headers=donor["headers"]).status_code == 403
    assert client.get("/api/dashboard/delivery", headers=donor["headers"]).status_code == 403
    assert client.get("/api/matches", headers=driver["headers"]).status_code == 403
