from datetime import datetime
from typing import Any, Dict, Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.security import utcnow
from app.database.base import Base


class DeliveryAssignment(Base):
    __tablename__ = "delivery_assignments"
    __table_args__ = (
        CheckConstraint(
            "current_status IN ('Donation Created', 'Donation Accepted', 'Pickup Scheduled', 'Food Collected', 'Food Delivered', 'Donation Completed', 'Donation Cancelled')",
            name="valid_tracking_stage",
        ),
        CheckConstraint(
            "delivery_mode IN ('partner', 'self_pickup')",
            name="valid_delivery_mode",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    # UNIQUE constraint guarantees at the database layer that a donation can only have ONE active assignment
    donation_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("donations.id", ondelete="CASCADE"), unique=True, nullable=False, index=True
    )
    donor_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ngo_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    delivery_partner_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    delivery_mode: Mapped[str] = mapped_column(
        String(20), default="partner", server_default="partner", nullable=False
    )

    current_status: Mapped[str] = mapped_column(
        String(40), default="Donation Created", nullable=False, index=True
    )
    pickup_scheduled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    collected_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    pickup_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    delivery_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    volunteer_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    volunteer_phone: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    driver_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    driver_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    driver_speed_kmh: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    driver_location_updated_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    donation: Mapped["Donation"] = relationship(back_populates="delivery_assignment")
    donor: Mapped["User"] = relationship(foreign_keys=[donor_id])
    ngo: Mapped[Optional["User"]] = relationship(foreign_keys=[ngo_id])
    delivery_partner: Mapped[Optional["User"]] = relationship(foreign_keys=[delivery_partner_id])
    history: Mapped[list["DonationStatusHistory"]] = relationship(
        back_populates="delivery_assignment",
        cascade="all, delete-orphan",
        order_by="DonationStatusHistory.created_at, DonationStatusHistory.id",
    )


class DonationStatusHistory(Base):
    __tablename__ = "delivery_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    delivery_assignment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("delivery_assignments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    donation_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("donations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(String(50), nullable=False)
    previous_status: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    changed_by_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    changed_by_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    delivery_assignment: Mapped["DeliveryAssignment"] = relationship(back_populates="history")


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    notification_type: Mapped[str] = mapped_column(String(50), default="info", nullable=False)
    related_entity_type: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    related_entity_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    link_url: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    read_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="notifications")


class ReportedIssue(Base):
    __tablename__ = "reported_issues"
    __table_args__ = (
        CheckConstraint(
            "issue_type IN ('contact_inquiry', 'food_safety', 'delivery_delay', 'quality_issue', 'account_issue', 'platform_bug', 'other')",
            name="valid_issue_type",
        ),
        CheckConstraint(
            "priority IN ('low', 'medium', 'high', 'critical')",
            name="valid_issue_priority",
        ),
        CheckConstraint(
            "status IN ('open', 'in_progress', 'resolved', 'dismissed')",
            name="valid_issue_status",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    reporter_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    reporter_name: Mapped[str] = mapped_column(String(150), nullable=False)
    reporter_email: Mapped[str] = mapped_column(String(255), nullable=False)
    issue_type: Mapped[str] = mapped_column(String(40), default="other", nullable=False)
    donation_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("donations.id", ondelete="SET NULL"), nullable=True
    )
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    priority: Mapped[str] = mapped_column(String(20), default="medium", nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="open", nullable=False, index=True)
    admin_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    resolved_by_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    reporter: Mapped[Optional["User"]] = relationship(foreign_keys=[reporter_user_id])
    resolver: Mapped[Optional["User"]] = relationship(foreign_keys=[resolved_by_user_id])


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    actor_role: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    action: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    details: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
