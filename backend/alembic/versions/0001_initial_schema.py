"""Initial FoodBridge AI schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-30

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # users
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("full_name", sa.String(length=150), nullable=False),
        sa.Column("phone", sa.String(length=40), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("role IN ('donor', 'ngo', 'delivery', 'admin')", name="valid_role"),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
    )
    op.create_index("ix_users_id", "users", ["id"], unique=False)
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_role", "users", ["role"], unique=False)

    # donor_profiles
    op.create_table(
        "donor_profiles",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("organization_name", sa.String(length=200), nullable=False),
        sa.Column("organization_type", sa.String(length=100), nullable=False),
        sa.Column("address", sa.String(length=500), nullable=False),
        sa.Column("city", sa.String(length=120), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("contact_person", sa.String(length=150), nullable=False),
        sa.Column("contact_phone", sa.String(length=40), nullable=False),
        sa.Column("fssai_license", sa.String(length=100), nullable=True),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("verified", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_donor_profiles_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_donor_profiles"),
        sa.UniqueConstraint("user_id", name="uq_donor_profiles_user_id"),
    )
    op.create_index("ix_donor_profiles_user_id", "donor_profiles", ["user_id"], unique=True)
    op.create_index("ix_donor_profiles_city", "donor_profiles", ["city"], unique=False)

    # ngo_profiles
    op.create_table(
        "ngo_profiles",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("organization_name", sa.String(length=200), nullable=False),
        sa.Column("registration_number", sa.String(length=120), nullable=True),
        sa.Column("focus_area", sa.String(length=200), nullable=False),
        sa.Column("address", sa.String(length=500), nullable=False),
        sa.Column("city", sa.String(length=120), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("contact_person", sa.String(length=150), nullable=False),
        sa.Column("contact_phone", sa.String(length=40), nullable=False),
        sa.Column("service_radius_km", sa.Float(), nullable=False, server_default="25.0"),
        sa.Column("beneficiary_capacity", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("verified", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("service_radius_km > 0", name="ngo_service_radius_positive"),
        sa.CheckConstraint("beneficiary_capacity >= 1", name="ngo_capacity_positive"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_ngo_profiles_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_ngo_profiles"),
        sa.UniqueConstraint("user_id", name="uq_ngo_profiles_user_id"),
    )
    op.create_index("ix_ngo_profiles_user_id", "ngo_profiles", ["user_id"], unique=True)
    op.create_index("ix_ngo_profiles_city", "ngo_profiles", ["city"], unique=False)

    # delivery_profiles
    op.create_table(
        "delivery_profiles",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("vehicle_type", sa.String(length=80), nullable=False),
        sa.Column("vehicle_number", sa.String(length=60), nullable=False),
        sa.Column("license_number", sa.String(length=100), nullable=True),
        sa.Column("address", sa.String(length=500), nullable=False),
        sa.Column("city", sa.String(length=120), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("service_radius_km", sa.Float(), nullable=False, server_default="25.0"),
        sa.Column("is_available", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("verified", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("service_radius_km > 0", name="delivery_service_radius_positive"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_delivery_profiles_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_delivery_profiles"),
        sa.UniqueConstraint("user_id", name="uq_delivery_profiles_user_id"),
    )
    op.create_index("ix_delivery_profiles_user_id", "delivery_profiles", ["user_id"], unique=True)
    op.create_index("ix_delivery_profiles_city", "delivery_profiles", ["city"], unique=False)

    # password_reset_tokens
    op.create_table(
        "password_reset_tokens",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("token_hash", sa.String(length=128), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_password_reset_tokens_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_password_reset_tokens"),
    )
    op.create_index("ix_password_reset_tokens_user_id", "password_reset_tokens", ["user_id"], unique=False)
    op.create_index("ix_password_reset_tokens_token_hash", "password_reset_tokens", ["token_hash"], unique=True)

    # revoked_tokens
    op.create_table(
        "revoked_tokens",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("jti", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_revoked_tokens_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_revoked_tokens"),
    )
    op.create_index("ix_revoked_tokens_jti", "revoked_tokens", ["jti"], unique=True)
    op.create_index("ix_revoked_tokens_user_id", "revoked_tokens", ["user_id"], unique=False)

    # donations
    op.create_table(
        "donations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("donation_code", sa.String(length=40), nullable=False),
        sa.Column("donor_id", sa.Integer(), nullable=False),
        sa.Column("accepted_ngo_id", sa.Integer(), nullable=True),
        sa.Column("accepted_request_id", sa.Integer(), nullable=True),
        sa.Column("food_name", sa.String(length=200), nullable=False),
        sa.Column("food_category", sa.String(length=80), nullable=False),
        sa.Column("food_description", sa.Text(), nullable=False),
        sa.Column("available_quantity_kg", sa.Float(), nullable=False),
        sa.Column("remaining_quantity_kg", sa.Float(), nullable=False),
        sa.Column("preparation_date", sa.String(length=20), nullable=False),
        sa.Column("preparation_time", sa.String(length=10), nullable=False),
        sa.Column("expiry_date", sa.String(length=20), nullable=False),
        sa.Column("safe_consumption_deadline", sa.DateTime(timezone=True), nullable=False),
        sa.Column("food_condition", sa.String(length=40), nullable=False),
        sa.Column("storage_condition", sa.String(length=40), nullable=False),
        sa.Column("estimated_people_served", sa.Integer(), nullable=False),
        sa.Column("pickup_location", sa.String(length=200), nullable=False),
        sa.Column("complete_address", sa.String(length=500), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("contact_number", sa.String(length=40), nullable=False),
        sa.Column("additional_instructions", sa.Text(), nullable=True),
        sa.Column("is_safe_for_donation", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("safety_notes", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="available"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("available_quantity_kg > 0", name="available_qty_positive"),
        sa.CheckConstraint("remaining_quantity_kg >= 0", name="remaining_qty_non_negative"),
        sa.CheckConstraint("estimated_people_served >= 1", name="people_served_positive"),
        sa.CheckConstraint(
            "food_condition IN ('freshly_cooked', 'refrigerated', 'packaged_sealed', 'room_temp_safe', 'unsafe', 'spoiled')",
            name="valid_food_condition",
        ),
        sa.CheckConstraint(
            "storage_condition IN ('hot_held', 'refrigerated', 'ambient_clean', 'improper')",
            name="valid_storage_condition",
        ),
        sa.CheckConstraint(
            "status IN ('available', 'accepted', 'pickup_scheduled', 'collected', 'delivered', 'completed', 'cancelled', 'expired', 'unsafe')",
            name="valid_donation_status",
        ),
        sa.ForeignKeyConstraint(["donor_id"], ["users.id"], name="fk_donations_donor_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["accepted_ngo_id"], ["users.id"], name="fk_donations_accepted_ngo_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_donations"),
    )
    op.create_index("ix_donations_id", "donations", ["id"], unique=False)
    op.create_index("ix_donations_donation_code", "donations", ["donation_code"], unique=True)
    op.create_index("ix_donations_donor_id", "donations", ["donor_id"], unique=False)
    op.create_index("ix_donations_accepted_ngo_id", "donations", ["accepted_ngo_id"], unique=False)
    op.create_index("ix_donations_food_category", "donations", ["food_category"], unique=False)
    op.create_index("ix_donations_safe_consumption_deadline", "donations", ["safe_consumption_deadline"], unique=False)
    op.create_index("ix_donations_pickup_location", "donations", ["pickup_location"], unique=False)
    op.create_index("ix_donations_status", "donations", ["status"], unique=False)

    # donation_images
    op.create_table(
        "donation_images",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("donation_id", sa.Integer(), nullable=False),
        sa.Column("file_name", sa.String(length=255), nullable=False),
        sa.Column("file_url", sa.String(length=500), nullable=False),
        sa.Column("storage_provider", sa.String(length=40), nullable=False),
        sa.Column("content_type", sa.String(length=80), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"], name="fk_donation_images_donation_id_donations", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_donation_images"),
    )
    op.create_index("ix_donation_images_donation_id", "donation_images", ["donation_id"], unique=False)

    # ngo_requirements
    op.create_table(
        "ngo_requirements",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("requirement_code", sa.String(length=40), nullable=False),
        sa.Column("ngo_id", sa.Integer(), nullable=False),
        sa.Column("required_food_name", sa.String(length=200), nullable=False),
        sa.Column("food_category", sa.String(length=80), nullable=False),
        sa.Column("required_quantity_kg", sa.Float(), nullable=False),
        sa.Column("people_to_feed", sa.Integer(), nullable=False),
        sa.Column("preferred_pickup_location", sa.String(length=200), nullable=False),
        sa.Column("complete_address", sa.String(length=500), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("max_distance_km", sa.Float(), nullable=False, server_default="25.0"),
        sa.Column("required_delivery_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("additional_requirements", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="open"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("required_quantity_kg > 0", name="required_qty_positive"),
        sa.CheckConstraint("people_to_feed >= 1", name="people_to_feed_positive"),
        sa.CheckConstraint("max_distance_km > 0", name="max_distance_positive"),
        sa.CheckConstraint(
            "status IN ('open', 'matched', 'fulfilled', 'cancelled', 'expired')",
            name="valid_requirement_status",
        ),
        sa.ForeignKeyConstraint(["ngo_id"], ["users.id"], name="fk_ngo_requirements_ngo_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_ngo_requirements"),
    )
    op.create_index("ix_ngo_requirements_id", "ngo_requirements", ["id"], unique=False)
    op.create_index("ix_ngo_requirements_requirement_code", "ngo_requirements", ["requirement_code"], unique=True)
    op.create_index("ix_ngo_requirements_ngo_id", "ngo_requirements", ["ngo_id"], unique=False)
    op.create_index("ix_ngo_requirements_food_category", "ngo_requirements", ["food_category"], unique=False)
    op.create_index("ix_ngo_requirements_status", "ngo_requirements", ["status"], unique=False)

    # matches
    op.create_table(
        "matches",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("donation_id", sa.Integer(), nullable=False),
        sa.Column("requirement_id", sa.Integer(), nullable=False),
        sa.Column("ngo_id", sa.Integer(), nullable=False),
        sa.Column("donor_id", sa.Integer(), nullable=False),
        sa.Column("overall_score", sa.Float(), nullable=False),
        sa.Column("match_label", sa.String(length=40), nullable=False),
        sa.Column("category_score", sa.Float(), nullable=False),
        sa.Column("quantity_score", sa.Float(), nullable=False),
        sa.Column("distance_score", sa.Float(), nullable=False),
        sa.Column("freshness_score", sa.Float(), nullable=False),
        sa.Column("pickup_feasibility_score", sa.Float(), nullable=False),
        sa.Column("distance_km", sa.Float(), nullable=False),
        sa.Column("remaining_safe_hours", sa.Float(), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column("score_breakdown", sa.JSON(), nullable=False),
        sa.Column("is_eligible", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_dismissed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"], name="fk_matches_donation_id_donations", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["requirement_id"], ["ngo_requirements.id"], name="fk_matches_requirement_id_ngo_requirements", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ngo_id"], ["users.id"], name="fk_matches_ngo_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["donor_id"], ["users.id"], name="fk_matches_donor_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_matches"),
        sa.UniqueConstraint("donation_id", "requirement_id", name="uq_match_donation_requirement"),
    )
    op.create_index("ix_matches_id", "matches", ["id"], unique=False)
    op.create_index("ix_matches_donation_id", "matches", ["donation_id"], unique=False)
    op.create_index("ix_matches_requirement_id", "matches", ["requirement_id"], unique=False)
    op.create_index("ix_matches_ngo_id", "matches", ["ngo_id"], unique=False)
    op.create_index("ix_matches_donor_id", "matches", ["donor_id"], unique=False)
    op.create_index("ix_matches_overall_score", "matches", ["overall_score"], unique=False)
    op.create_index("ix_matches_is_eligible", "matches", ["is_eligible"], unique=False)

    # donation_requests
    op.create_table(
        "donation_requests",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("donation_id", sa.Integer(), nullable=False),
        sa.Column("requirement_id", sa.Integer(), nullable=True),
        sa.Column("ngo_id", sa.Integer(), nullable=False),
        sa.Column("donor_id", sa.Integer(), nullable=False),
        sa.Column("match_result_id", sa.Integer(), nullable=True),
        sa.Column("requested_quantity_kg", sa.Float(), nullable=False),
        sa.Column("proposed_pickup_time", sa.DateTime(timezone=True), nullable=True),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("initiated_by", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("requested_quantity_kg > 0", name="requested_qty_positive"),
        sa.CheckConstraint("initiated_by IN ('ngo', 'donor')", name="valid_initiated_by"),
        sa.CheckConstraint("status IN ('pending', 'accepted', 'rejected', 'cancelled')", name="valid_request_status"),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"], name="fk_donation_requests_donation_id_donations", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["requirement_id"], ["ngo_requirements.id"], name="fk_donation_requests_requirement_id_ngo_requirements", ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["ngo_id"], ["users.id"], name="fk_donation_requests_ngo_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["donor_id"], ["users.id"], name="fk_donation_requests_donor_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["match_result_id"], ["matches.id"], name="fk_donation_requests_match_result_id_matches", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_donation_requests"),
    )
    op.create_index("ix_donation_requests_id", "donation_requests", ["id"], unique=False)
    op.create_index("ix_donation_requests_donation_id", "donation_requests", ["donation_id"], unique=False)
    op.create_index("ix_donation_requests_ngo_id", "donation_requests", ["ngo_id"], unique=False)
    op.create_index("ix_donation_requests_donor_id", "donation_requests", ["donor_id"], unique=False)
    op.create_index("ix_donation_requests_status", "donation_requests", ["status"], unique=False)

    # delivery_assignments
    op.create_table(
        "delivery_assignments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("donation_id", sa.Integer(), nullable=False),
        sa.Column("donor_id", sa.Integer(), nullable=False),
        sa.Column("ngo_id", sa.Integer(), nullable=True),
        sa.Column("delivery_partner_id", sa.Integer(), nullable=True),
        sa.Column("current_status", sa.String(length=40), nullable=False, server_default="Donation Created"),
        sa.Column("pickup_scheduled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("collected_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("pickup_notes", sa.Text(), nullable=True),
        sa.Column("delivery_notes", sa.Text(), nullable=True),
        sa.Column("volunteer_name", sa.String(length=150), nullable=True),
        sa.Column("volunteer_phone", sa.String(length=40), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "current_status IN ('Donation Created', 'Donation Accepted', 'Pickup Scheduled', 'Food Collected', 'Food Delivered', 'Donation Completed', 'Donation Cancelled')",
            name="valid_tracking_stage",
        ),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"], name="fk_delivery_assignments_donation_id_donations", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["donor_id"], ["users.id"], name="fk_delivery_assignments_donor_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ngo_id"], ["users.id"], name="fk_delivery_assignments_ngo_id_users", ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["delivery_partner_id"], ["users.id"], name="fk_delivery_assignments_delivery_partner_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_delivery_assignments"),
        sa.UniqueConstraint("donation_id", name="uq_delivery_assignments_donation_id"),
    )
    op.create_index("ix_delivery_assignments_id", "delivery_assignments", ["id"], unique=False)
    op.create_index("ix_delivery_assignments_donation_id", "delivery_assignments", ["donation_id"], unique=True)
    op.create_index("ix_delivery_assignments_donor_id", "delivery_assignments", ["donor_id"], unique=False)
    op.create_index("ix_delivery_assignments_ngo_id", "delivery_assignments", ["ngo_id"], unique=False)
    op.create_index("ix_delivery_assignments_delivery_partner_id", "delivery_assignments", ["delivery_partner_id"], unique=False)
    op.create_index("ix_delivery_assignments_current_status", "delivery_assignments", ["current_status"], unique=False)

    # delivery_history
    op.create_table(
        "delivery_history",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("delivery_assignment_id", sa.Integer(), nullable=False),
        sa.Column("donation_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=50), nullable=False),
        sa.Column("previous_status", sa.String(length=50), nullable=True),
        sa.Column("changed_by_user_id", sa.Integer(), nullable=True),
        sa.Column("changed_by_name", sa.String(length=150), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["delivery_assignment_id"], ["delivery_assignments.id"], name="fk_delivery_history_delivery_assignment_id_delivery_assignments", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"], name="fk_delivery_history_donation_id_donations", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["changed_by_user_id"], ["users.id"], name="fk_delivery_history_changed_by_user_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_delivery_history"),
    )
    op.create_index("ix_delivery_history_id", "delivery_history", ["id"], unique=False)
    op.create_index("ix_delivery_history_delivery_assignment_id", "delivery_history", ["delivery_assignment_id"], unique=False)
    op.create_index("ix_delivery_history_donation_id", "delivery_history", ["donation_id"], unique=False)

    # notifications
    op.create_table(
        "notifications",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("notification_type", sa.String(length=50), nullable=False),
        sa.Column("related_entity_type", sa.String(length=60), nullable=True),
        sa.Column("related_entity_id", sa.Integer(), nullable=True),
        sa.Column("link_url", sa.String(length=255), nullable=True),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_notifications_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_notifications"),
    )
    op.create_index("ix_notifications_id", "notifications", ["id"], unique=False)
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"], unique=False)
    op.create_index("ix_notifications_is_read", "notifications", ["is_read"], unique=False)

    # reported_issues
    op.create_table(
        "reported_issues",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("reporter_user_id", sa.Integer(), nullable=True),
        sa.Column("reporter_name", sa.String(length=150), nullable=False),
        sa.Column("reporter_email", sa.String(length=255), nullable=False),
        sa.Column("issue_type", sa.String(length=40), nullable=False),
        sa.Column("donation_id", sa.Integer(), nullable=True),
        sa.Column("subject", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("priority", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="open"),
        sa.Column("admin_notes", sa.Text(), nullable=True),
        sa.Column("resolved_by_user_id", sa.Integer(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "issue_type IN ('contact_inquiry', 'food_safety', 'delivery_delay', 'quality_issue', 'account_issue', 'platform_bug', 'other')",
            name="valid_issue_type",
        ),
        sa.CheckConstraint("priority IN ('low', 'medium', 'high', 'critical')", name="valid_issue_priority"),
        sa.CheckConstraint("status IN ('open', 'in_progress', 'resolved', 'dismissed')", name="valid_issue_status"),
        sa.ForeignKeyConstraint(["reporter_user_id"], ["users.id"], name="fk_reported_issues_reporter_user_id_users", ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["donation_id"], ["donations.id"], name="fk_reported_issues_donation_id_donations", ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["resolved_by_user_id"], ["users.id"], name="fk_reported_issues_resolved_by_user_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_reported_issues"),
    )
    op.create_index("ix_reported_issues_id", "reported_issues", ["id"], unique=False)
    op.create_index("ix_reported_issues_reporter_user_id", "reported_issues", ["reporter_user_id"], unique=False)
    op.create_index("ix_reported_issues_status", "reported_issues", ["status"], unique=False)

    # activity_logs
    op.create_table(
        "activity_logs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("actor_email", sa.String(length=255), nullable=True),
        sa.Column("actor_role", sa.String(length=20), nullable=True),
        sa.Column("action", sa.String(length=100), nullable=False),
        sa.Column("entity_type", sa.String(length=60), nullable=False),
        sa.Column("entity_id", sa.Integer(), nullable=True),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_activity_logs_user_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_activity_logs"),
    )
    op.create_index("ix_activity_logs_id", "activity_logs", ["id"], unique=False)
    op.create_index("ix_activity_logs_user_id", "activity_logs", ["user_id"], unique=False)
    op.create_index("ix_activity_logs_action", "activity_logs", ["action"], unique=False)
    op.create_index("ix_activity_logs_created_at", "activity_logs", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_table("activity_logs")
    op.drop_table("reported_issues")
    op.drop_table("notifications")
    op.drop_table("delivery_history")
    op.drop_table("delivery_assignments")
    op.drop_table("donation_requests")
    op.drop_table("matches")
    op.drop_table("ngo_requirements")
    op.drop_table("donation_images")
    op.drop_table("donations")
    op.drop_table("revoked_tokens")
    op.drop_table("password_reset_tokens")
    op.drop_table("delivery_profiles")
    op.drop_table("ngo_profiles")
    op.drop_table("donor_profiles")
    op.drop_table("users")
