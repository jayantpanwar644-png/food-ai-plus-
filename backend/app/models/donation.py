from datetime import datetime
from typing import Any, Dict, Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.security import utcnow
from app.database.base import Base


class Donation(Base):
    __tablename__ = "donations"
    __table_args__ = (
        CheckConstraint("available_quantity_kg > 0", name="available_qty_positive"),
        CheckConstraint("remaining_quantity_kg >= 0", name="remaining_qty_non_negative"),
        CheckConstraint("estimated_people_served >= 1", name="people_served_positive"),
        CheckConstraint(
            "food_condition IN ('freshly_cooked', 'refrigerated', 'packaged_sealed', 'room_temp_safe', 'unsafe', 'spoiled')",
            name="valid_food_condition",
        ),
        CheckConstraint(
            "storage_condition IN ('hot_held', 'refrigerated', 'ambient_clean', 'improper')",
            name="valid_storage_condition",
        ),
        CheckConstraint(
            "status IN ('available', 'accepted', 'pickup_scheduled', 'collected', 'delivered', 'completed', 'cancelled', 'expired', 'unsafe')",
            name="valid_donation_status",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    donation_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    donor_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    accepted_ngo_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    accepted_request_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    food_name: Mapped[str] = mapped_column(String(200), nullable=False)
    food_category: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    food_description: Mapped[str] = mapped_column(Text, nullable=False)
    available_quantity_kg: Mapped[float] = mapped_column(Float, nullable=False)
    remaining_quantity_kg: Mapped[float] = mapped_column(Float, nullable=False)
    preparation_date: Mapped[str] = mapped_column(String(20), nullable=False)  # YYYY-MM-DD
    preparation_time: Mapped[str] = mapped_column(String(10), nullable=False)  # HH:MM
    expiry_date: Mapped[str] = mapped_column(String(20), nullable=False)  # YYYY-MM-DD
    safe_consumption_deadline: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    food_condition: Mapped[str] = mapped_column(String(40), nullable=False)
    storage_condition: Mapped[str] = mapped_column(String(40), nullable=False)
    estimated_people_served: Mapped[int] = mapped_column(Integer, nullable=False)

    pickup_location: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    complete_address: Mapped[str] = mapped_column(String(500), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    contact_number: Mapped[str] = mapped_column(String(40), nullable=False)
    additional_instructions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    is_safe_for_donation: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    safety_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="available", nullable=False, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    donor: Mapped["User"] = relationship(foreign_keys=[donor_id])
    accepted_ngo: Mapped[Optional["User"]] = relationship(foreign_keys=[accepted_ngo_id])
    images: Mapped[list["DonationImage"]] = relationship(
        back_populates="donation", cascade="all, delete-orphan", order_by="DonationImage.id"
    )
    delivery_assignment: Mapped[Optional["DeliveryAssignment"]] = relationship(
        back_populates="donation", uselist=False, cascade="all, delete-orphan"
    )


class DonationImage(Base):
    __tablename__ = "donation_images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    donation_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("donations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_url: Mapped[str] = mapped_column(String(500), nullable=False)
    storage_provider: Mapped[str] = mapped_column(String(40), default="local", nullable=False)
    content_type: Mapped[str] = mapped_column(String(80), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    donation: Mapped["Donation"] = relationship(back_populates="images")


class FoodRequirement(Base):
    __tablename__ = "ngo_requirements"
    __table_args__ = (
        CheckConstraint("required_quantity_kg > 0", name="required_qty_positive"),
        CheckConstraint("people_to_feed >= 1", name="people_to_feed_positive"),
        CheckConstraint("max_distance_km > 0", name="max_distance_positive"),
        CheckConstraint(
            "status IN ('open', 'matched', 'fulfilled', 'cancelled', 'expired')",
            name="valid_requirement_status",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    requirement_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    ngo_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    required_food_name: Mapped[str] = mapped_column(String(200), nullable=False)
    food_category: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    required_quantity_kg: Mapped[float] = mapped_column(Float, nullable=False)
    people_to_feed: Mapped[int] = mapped_column(Integer, nullable=False)
    preferred_pickup_location: Mapped[str] = mapped_column(String(200), nullable=False)
    complete_address: Mapped[str] = mapped_column(String(500), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    max_distance_km: Mapped[float] = mapped_column(Float, default=25.0, nullable=False)
    required_delivery_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    additional_requirements: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="open", nullable=False, index=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    ngo: Mapped["User"] = relationship(foreign_keys=[ngo_id])


class MatchResult(Base):
    __tablename__ = "matches"
    __table_args__ = (
        UniqueConstraint("donation_id", "requirement_id", name="uq_match_donation_requirement"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    donation_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("donations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    requirement_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ngo_requirements.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ngo_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    donor_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    overall_score: Mapped[float] = mapped_column(Float, nullable=False, index=True)
    match_label: Mapped[str] = mapped_column(String(40), nullable=False)
    category_score: Mapped[float] = mapped_column(Float, nullable=False)
    quantity_score: Mapped[float] = mapped_column(Float, nullable=False)
    distance_score: Mapped[float] = mapped_column(Float, nullable=False)
    freshness_score: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_feasibility_score: Mapped[float] = mapped_column(Float, nullable=False)
    distance_km: Mapped[float] = mapped_column(Float, nullable=False)
    remaining_safe_hours: Mapped[float] = mapped_column(Float, nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    score_breakdown: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    is_eligible: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    is_dismissed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    donation: Mapped["Donation"] = relationship(foreign_keys=[donation_id])
    requirement: Mapped["FoodRequirement"] = relationship(foreign_keys=[requirement_id])
    ngo: Mapped["User"] = relationship(foreign_keys=[ngo_id])
    donor: Mapped["User"] = relationship(foreign_keys=[donor_id])


class DonationRequest(Base):
    __tablename__ = "donation_requests"
    __table_args__ = (
        CheckConstraint("requested_quantity_kg > 0", name="requested_qty_positive"),
        CheckConstraint("initiated_by IN ('ngo', 'donor')", name="valid_initiated_by"),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'rejected', 'cancelled')",
            name="valid_request_status",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    donation_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("donations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    requirement_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("ngo_requirements.id", ondelete="SET NULL"), nullable=True
    )
    ngo_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    donor_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    match_result_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("matches.id", ondelete="SET NULL"), nullable=True
    )
    requested_quantity_kg: Mapped[float] = mapped_column(Float, nullable=False)
    proposed_pickup_time: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    initiated_by: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending", nullable=False, index=True)
    responded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    donation: Mapped["Donation"] = relationship(foreign_keys=[donation_id])
    ngo: Mapped["User"] = relationship(foreign_keys=[ngo_id])
    donor: Mapped["User"] = relationship(foreign_keys=[donor_id])
    match_result: Mapped[Optional["MatchResult"]] = relationship(foreign_keys=[match_result_id])
