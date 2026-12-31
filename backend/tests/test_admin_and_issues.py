from conftest import login_actor, register_actor


def test_admin_console_issues_and_user_suspension(client, admin_user):
    donor = register_actor(client, role="donor", email="ad_donor@example.org")
    admin = login_actor(client, admin_user.email, "AdminPass123!")

    # Public contact inquiry persisted in DB
    inq = client.post(
        "/api/issues",
        json={
            "reporter_name": "Meera Nair",
            "reporter_email": "meera@hotelgroup.org",
            "issue_type": "contact_inquiry",
            "subject": "Hotel chain onboarding",
            "description": "We want to onboard 6 hotels in NCR.",
        },
    )
    assert inq.status_code == 201

    # Authenticated user reports problem
    prob = client.post(
        "/api/issues",
        headers=donor["headers"],
        json={
            "issue_type": "delivery_delay",
            "subject": "Pickup delayed",
            "description": "Partner delayed by 20 mins.",
            "priority": "high",
        },
    )
    assert prob.status_code == 201
    issue_id = prob.json()["id"]

    # User sees own reported issue
    mine = client.get("/api/issues/mine", headers=donor["headers"]).json()
    assert len(mine) == 1

    # Admin sees both issues and overview counts match
    ov = client.get("/api/admin/overview", headers=admin["headers"]).json()
    assert ov["open_issues"] == 2
    assert ov["total_donors"] == 1

    # Admin resolves issue -> reporter gets notification
    res = client.put(
        f"/api/admin/issues/{issue_id}",
        headers=admin["headers"],
        json={"status": "resolved", "admin_notes": "Coordinated backup driver."},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "resolved"
    assert res.json()["resolved_at"] is not None

    # Admin suspends donor -> donor's token & login are rejected
    sus = client.put(
        f"/api/admin/users/{donor['user']['id']}",
        headers=admin["headers"],
        json={"is_active": False, "verified": False},
    )
    assert sus.status_code == 200
    assert sus.json()["is_active"] is False
    assert client.get("/api/auth/me", headers=donor["headers"]).status_code == 403
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "ad_donor@example.org", "password": "StrongPass123!"},
        ).status_code
        == 403
    )

    # Admin activity log contains entries
    activity = client.get("/api/admin/activity", headers=admin["headers"]).json()
    actions = {a["action"] for a in activity}
    assert "admin.issue_updated" in actions
    assert "admin.user_updated" in actions
    assert "issue.reported" in actions
