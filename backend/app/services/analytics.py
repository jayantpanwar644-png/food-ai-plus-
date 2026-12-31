from collections import defaultdict
from typing import Iterable

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.donation import Donation, DonationRequest, FoodRequirement, MatchResult
from app.models.tracking import DeliveryAssignment, Notification, ReportedIssue
from app.models.user import User
from app.schemas.dashboard import (
    AdminDashboardData,
    CategoryStat,
    DeliveryDashboardData,
    DonorDashboardData,
    FeaturedMatchPublic,
    NGODashboardData,
    PublicImpactStats,
    TrendPoint,
)
from app.services.matching import expire_stale_donations, haversine_km


SAVED_STATUSES = {"accepted", "pickup_scheduled", "collected", "delivered", "completed"}
ACTIVE_STATUSES = {"available", "accepted", "pickup_scheduled", "collected", "delivered"}


def _category_breakdown(donations: Iterable[Donation]) -> list[CategoryStat]:
    totals: dict[str, dict[str, float]] = defaultdict(lambda: {"count": 0, "kg": 0.0})
    for d in donations:
        totals[d.food_category]["count"] += 1
        totals[d.food_category]["kg"] += float(d.available_quantity_kg)
    return [
        CategoryStat(category=cat, count=int(v["count"]), quantity_kg=round(v["kg"], 1))
        for cat, v in sorted(totals.items(), key=lambda x: -x[1]["kg"])
    ]


def _monthly_trends(donations: Iterable[Donation]) -> list[TrendPoint]:
    buckets: dict[str, dict[str, float]] = defaultdict(lambda: {"donations": 0, "kg": 0.0, "people": 0})
    for d in donations:
        label = d.created_at.strftime("%b %Y")
        buckets[label]["donations"] += 1
        buckets[label]["kg"] += float(d.available_quantity_kg)
        buckets[label]["people"] += int(d.estimated_people_served)
    # Sort chronologically by parsing month label
    from datetime import datetime

    ordered = sorted(buckets.items(), key=lambda kv: datetime.strptime(kv[0], "%b %Y"))
    return [
        TrendPoint(
            label=label,
            donations=int(vals["donations"]),
            quantity_kg=round(vals["kg"], 1),
            people_fed=int(vals["people"]),
        )
        for label, vals in ordered[-6:]
    ]


def get_public_impact_stats(db: Session) -> PublicImpactStats:
    expire_stale_donations(db)
    all_donations = db.query(Donation).all()
    saved = [d for d in all_donations if d.status in SAVED_STATUSES]
    completed = [d for d in all_donations if d.status == "completed"]

    active_donors = (
        db.query(func.count(User.id)).filter(User.role == "donor", User.is_active.is_(True)).scalar() or 0
    )
    active_ngos = (
        db.query(func.count(User.id)).filter(User.role == "ngo", User.is_active.is_(True)).scalar() or 0
    )
    eligible_matches = (
        db.query(func.count(MatchResult.id)).filter(MatchResult.is_eligible.is_(True)).scalar() or 0
    )

    top_match = (
        db.query(MatchResult, Donation)
        .join(Donation, MatchResult.donation_id == Donation.id)
        .filter(MatchResult.is_eligible.is_(True), Donation.status == "available")
        .order_by(MatchResult.overall_score.desc(), MatchResult.updated_at.desc())
        .first()
    )
    featured = None
    if top_match:
        m, d = top_match
        featured = FeaturedMatchPublic(
            food_category=d.food_category,
            distance_km=round(float(m.distance_km), 1),
            quantity_kg=round(float(d.remaining_quantity_kg), 1),
            overall_score=round(float(m.overall_score), 1),
            match_label=m.match_label,
        )

    return PublicImpactStats(
        total_food_saved_kg=round(sum(d.available_quantity_kg for d in saved), 1),
        total_meals_served=int(sum(d.estimated_people_served for d in saved)),
        total_donations_count=len(all_donations),
        completed_donations_count=len(completed),
        active_donors_count=int(active_donors),
        active_ngos_count=int(active_ngos),
        successful_matches_count=int(eligible_matches),
        featured_match=featured,
    )


def get_donor_dashboard(db: Session, user: User) -> DonorDashboardData:
    expire_stale_donations(db)
    donations = db.query(Donation).filter(Donation.donor_id == user.id).all()
    saved = [d for d in donations if d.status in SAVED_STATUSES]
    active = [d for d in donations if d.status in ACTIVE_STATUSES]
    completed = [d for d in donations if d.status == "completed"]

    successful_matches = (
        db.query(func.count(MatchResult.id))
        .filter(MatchResult.donor_id == user.id, MatchResult.is_eligible.is_(True))
        .scalar()
        or 0
    )
    pending_requests = (
        db.query(func.count(DonationRequest.id))
        .filter(
            DonationRequest.donor_id == user.id,
            DonationRequest.status == "pending",
            DonationRequest.initiated_by == "ngo",
        )
        .scalar()
        or 0
    )
    unread = (
        db.query(func.count(Notification.id))
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .scalar()
        or 0
    )

    return DonorDashboardData(
        total_food_donated_kg=round(sum(d.available_quantity_kg for d in donations), 1),
        active_donations=len(active),
        successful_matches=int(successful_matches),
        pending_requests=int(pending_requests),
        completed_donations=len(completed),
        total_people_fed=int(sum(d.estimated_people_served for d in saved)),
        food_saved_from_wastage_kg=round(sum(d.available_quantity_kg for d in saved), 1),
        unread_notifications=int(unread),
        category_breakdown=_category_breakdown(donations),
        monthly_trends=_monthly_trends(donations),
    )


def get_ngo_dashboard(db: Session, user: User) -> NGODashboardData:
    expire_stale_donations(db)
    received = (
        db.query(Donation)
        .filter(Donation.accepted_ngo_id == user.id, Donation.status.in_(SAVED_STATUSES))
        .all()
    )
    open_reqs = (
        db.query(func.count(FoodRequirement.id))
        .filter(FoodRequirement.ngo_id == user.id, FoodRequirement.status == "open")
        .scalar()
        or 0
    )
    available_donations = (
        db.query(Donation)
        .filter(
            Donation.status == "available",
            Donation.is_safe_for_donation.is_(True),
            Donation.accepted_ngo_id.is_(None),
            Donation.remaining_quantity_kg > 0,
        )
        .all()
    )
    prof = user.ngo_profile
    if prof and prof.latitude is not None and prof.longitude is not None:
        radius = prof.service_radius_km or 25.0
        nearby_count = sum(
            1
            for d in available_donations
            if haversine_km(prof.latitude, prof.longitude, d.latitude, d.longitude) <= radius
        )
    else:
        nearby_count = len(available_donations)

    successful_matches = (
        db.query(func.count(MatchResult.id))
        .filter(
            MatchResult.ngo_id == user.id,
            MatchResult.is_eligible.is_(True),
            MatchResult.is_dismissed.is_(False),
        )
        .scalar()
        or 0
    )
    pending_requests = (
        db.query(func.count(DonationRequest.id))
        .filter(DonationRequest.ngo_id == user.id, DonationRequest.status == "pending")
        .scalar()
        or 0
    )
    unread = (
        db.query(func.count(Notification.id))
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .scalar()
        or 0
    )

    return NGODashboardData(
        total_food_received_kg=round(sum(d.available_quantity_kg for d in received), 1),
        active_food_requests=int(open_reqs),
        available_nearby_donations=int(nearby_count),
        successful_matches=int(successful_matches),
        pending_requests=int(pending_requests),
        people_helped=int(sum(d.estimated_people_served for d in received)),
        unread_notifications=int(unread),
        category_breakdown=_category_breakdown(received),
        monthly_trends=_monthly_trends(received),
    )


def get_delivery_dashboard(db: Session, user: User) -> DeliveryDashboardData:
    open_jobs = (
        db.query(func.count(DeliveryAssignment.id))
        .filter(
            DeliveryAssignment.ngo_id.is_not(None),
            DeliveryAssignment.delivery_partner_id.is_(None),
            DeliveryAssignment.delivery_mode == "partner",
            DeliveryAssignment.current_status.in_(["Donation Accepted", "Pickup Scheduled"]),
        )
        .scalar()
        or 0
    )
    my_assignments = (
        db.query(DeliveryAssignment)
        .filter(DeliveryAssignment.delivery_partner_id == user.id)
        .all()
    )
    active = [a for a in my_assignments if a.current_status not in {"Donation Completed", "Donation Cancelled"}]
    completed = [a for a in my_assignments if a.current_status == "Donation Completed"]
    completed_donations = [a.donation for a in completed if a.donation is not None]

    unread = (
        db.query(func.count(Notification.id))
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .scalar()
        or 0
    )

    return DeliveryDashboardData(
        total_deliveries_completed=len(completed),
        active_deliveries=len(active),
        available_pickup_jobs=int(open_jobs),
        total_kg_delivered=round(sum(d.available_quantity_kg for d in completed_donations), 1),
        people_served=int(sum(d.estimated_people_served for d in completed_donations)),
        unread_notifications=int(unread),
        monthly_trends=_monthly_trends(completed_donations),
    )


def get_admin_dashboard(db: Session) -> AdminDashboardData:
    expire_stale_donations(db)
    total_users = db.query(func.count(User.id)).scalar() or 0
    total_donors = db.query(func.count(User.id)).filter(User.role == "donor").scalar() or 0
    total_ngos = db.query(func.count(User.id)).filter(User.role == "ngo").scalar() or 0
    total_delivery = db.query(func.count(User.id)).filter(User.role == "delivery").scalar() or 0

    donations = db.query(Donation).all()
    active_donations = [d for d in donations if d.status in ACTIVE_STATUSES]
    completed_donations = [d for d in donations if d.status == "completed"]
    saved_donations = [d for d in donations if d.status in SAVED_STATUSES]

    total_reqs = db.query(func.count(FoodRequirement.id)).scalar() or 0
    open_reqs = db.query(func.count(FoodRequirement.id)).filter(FoodRequirement.status == "open").scalar() or 0

    active_deliveries = (
        db.query(func.count(DeliveryAssignment.id))
        .filter(
            DeliveryAssignment.ngo_id.is_not(None),
            DeliveryAssignment.current_status.notin_(["Donation Completed", "Donation Cancelled"]),
        )
        .scalar()
        or 0
    )
    completed_deliveries = (
        db.query(func.count(DeliveryAssignment.id))
        .filter(DeliveryAssignment.current_status == "Donation Completed")
        .scalar()
        or 0
    )
    open_issues = (
        db.query(func.count(ReportedIssue.id))
        .filter(ReportedIssue.status.in_(["open", "in_progress"]))
        .scalar()
        or 0
    )

    return AdminDashboardData(
        total_users=int(total_users),
        total_donors=int(total_donors),
        total_ngos=int(total_ngos),
        total_delivery_partners=int(total_delivery),
        total_donations=len(donations),
        active_donations=len(active_donations),
        completed_donations=len(completed_donations),
        total_requirements=int(total_reqs),
        open_requirements=int(open_reqs),
        active_deliveries=int(active_deliveries),
        completed_deliveries=int(completed_deliveries),
        total_food_saved_kg=round(sum(d.available_quantity_kg for d in saved_donations), 1),
        total_meals_served=int(sum(d.estimated_people_served for d in saved_donations)),
        open_issues=int(open_issues),
        category_breakdown=_category_breakdown(donations),
        monthly_trends=_monthly_trends(donations),
    )
