from typing import Any, Dict, Optional

from fastapi import HTTPException, status
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.realtime import realtime
from app.core.security import utcnow
from app.models.donation import (
    Donation,
    DonationRequest,
    FoodRequirement,
    MatchResult,
)
from app.models.tracking import (
    ActivityLog,
    DeliveryAssignment,
    DonationStatusHistory,
    Notification,
)
from app.models.user import DeliveryProfile, User
from app.schemas.donation import (
    DonationOut,
    DonorSummaryOut,
    NGOSummaryOut,
    RequirementOut,
    UploadedImageOut,
)
from app.schemas.matching import DonationRequestOut, MatchResultOut
from app.schemas.tracking import StatusHistoryOut, TrackingRecordOut
from app.services.matching import haversine_km


STAGES = [
    "Donation Created",
    "Donation Accepted",
    "Pickup Scheduled",
    "Food Collected",
    "Food Delivered",
    "Donation Completed",
]

STAGE_TO_DONATION_STATUS = {
    "Donation Created": "available",
    "Donation Accepted": "accepted",
    "Pickup Scheduled": "pickup_scheduled",
    "Food Collected": "collected",
    "Food Delivered": "delivered",
    "Donation Completed": "completed",
    "Donation Cancelled": "cancelled",
}


def create_notification(
    db: Session,
    user_id: int,
    title: str,
    message: str,
    notification_type: str = "info",
    related_entity_type: Optional[str] = None,
    related_entity_id: Optional[int] = None,
    link_url: Optional[str] = None,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        title=title[:200],
        message=message,
        notification_type=notification_type,
        related_entity_type=related_entity_type,
        related_entity_id=related_entity_id,
        link_url=link_url,
    )
    db.add(notif)
    realtime.emit_after_commit(
        db,
        "notification_created",
        target_user_ids=[user_id],
        data={"title": title[:200], "notification_type": notification_type},
    )
    return notif


def log_activity(
    db: Session,
    action: str,
    entity_type: str,
    entity_id: Optional[int] = None,
    user: Optional[User] = None,
    details: Optional[Dict[str, Any]] = None,
) -> ActivityLog:
    entry = ActivityLog(
        user_id=user.id if user else None,
        actor_email=user.email if user else None,
        actor_role=user.role if user else None,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details or {},
    )
    db.add(entry)
    return entry


def notify_available_delivery_partners(db: Session, donation: Donation, ngo_org: str) -> None:
    partners = (
        db.query(User)
        .join(DeliveryProfile, DeliveryProfile.user_id == User.id)
        .filter(
            User.role == "delivery",
            User.is_active.is_(True),
            DeliveryProfile.is_available.is_(True),
        )
        .all()
    )
    for partner in partners:
        create_notification(
            db,
            user_id=partner.id,
            title="New Delivery Pickup Available",
            message=f"{donation.food_name} ({donation.available_quantity_kg} kg) needs pickup from {donation.pickup_location} for {ngo_org}.",
            notification_type="delivery",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url=f"/tracking/{donation.id}",
        )


def ensure_tracking_assignment(db: Session, donation: Donation, actor: User | None = None) -> DeliveryAssignment:
    assignment = (
        db.query(DeliveryAssignment)
        .filter(DeliveryAssignment.donation_id == donation.id)
        .first()
    )
    if assignment:
        return assignment

    assignment = DeliveryAssignment(
        donation_id=donation.id,
        donor_id=donation.donor_id,
        ngo_id=donation.accepted_ngo_id,
        current_status="Donation Created",
    )
    db.add(assignment)
    db.flush()

    db.add(
        DonationStatusHistory(
            delivery_assignment_id=assignment.id,
            donation_id=donation.id,
            status="Donation Created",
            previous_status=None,
            changed_by_user_id=actor.id if actor else donation.donor_id,
            changed_by_name=actor.full_name if actor else "System",
            notes=f"Donation {donation.donation_code} listed and safety verified.",
        )
    )
    db.flush()
    return assignment


def atomic_accept_donation(
    db: Session,
    *,
    donation_id: int,
    ngo_user: User,
    actor: User,
    request_obj: Optional[DonationRequest] = None,
    requirement_id: Optional[int] = None,
    notes: Optional[str] = None,
    delivery_mode: str = "partner",
    delivery_partner_id: Optional[int] = None,
) -> Donation:
    """Atomically lock and accept a donation so two NGOs can never accept the same donation."""
    # Row-level lock on PostgreSQL (no-op on SQLite, where the conditional UPDATE + UNIQUE index protect us)
    query = db.query(Donation).filter(Donation.id == donation_id)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        query = query.with_for_update()

    donation = query.first()
    if not donation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")

    if donation.status != "available" or donation.accepted_ngo_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This donation has already been accepted or is no longer available.",
        )

    if not donation.is_safe_for_donation:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This donation did not pass food safety checks and cannot be accepted.",
        )

    # Validate chosen delivery partner BEFORE locking/mutating the donation
    assigned_driver: Optional[User] = None
    if delivery_mode == "partner" and delivery_partner_id is not None:
        assigned_driver = (
            db.query(User)
            .options(joinedload(User.delivery_profile))
            .join(DeliveryProfile, DeliveryProfile.user_id == User.id)
            .filter(
                User.id == delivery_partner_id,
                User.role == "delivery",
                User.is_active.is_(True),
                DeliveryProfile.is_available.is_(True),
            )
            .first()
        )
        if not assigned_driver:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected delivery partner is no longer available. Please pick another partner or choose self-pickup.",
            )
    elif delivery_mode == "self_pickup":
        delivery_partner_id = None

    now = utcnow()
    # Atomic compare-and-swap UPDATE
    res = db.execute(
        update(Donation)
        .where(
            Donation.id == donation_id,
            Donation.status == "available",
            Donation.accepted_ngo_id.is_(None),
        )
        .values(
            status="accepted",
            accepted_ngo_id=ngo_user.id,
            accepted_request_id=request_obj.id if request_obj else None,
            remaining_quantity_kg=0.0,
            updated_at=now,
        )
    )
    if res.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This donation was just accepted by another NGO.",
        )

    db.refresh(donation)

    if request_obj:
        request_obj.status = "accepted"
        request_obj.responded_at = now

    # Reject all competing pending requests for this donation and notify those NGOs
    competing_query = db.query(DonationRequest).filter(
        DonationRequest.donation_id == donation_id,
        DonationRequest.status == "pending",
    )
    if request_obj:
        competing_query = competing_query.filter(DonationRequest.id != request_obj.id)
    for other_req in competing_query.all():
        other_req.status = "rejected"
        other_req.responded_at = now
        create_notification(
            db,
            user_id=other_req.ngo_id,
            title="Donation Already Claimed",
            message=f"'{donation.food_name}' ({donation.donation_code}) was accepted by another NGO.",
            notification_type="request",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url="/matches",
        )

    # Mark matches for this donation ineligible since it's locked
    db.query(MatchResult).filter(MatchResult.donation_id == donation_id).update(
        {"is_eligible": False}, synchronize_session=False
    )

    # Update linked requirement status if supplied
    target_req_id = requirement_id or (request_obj.requirement_id if request_obj else None)
    if target_req_id:
        linked_req = db.query(FoodRequirement).filter(FoodRequirement.id == target_req_id).first()
        if linked_req and linked_req.ngo_id == ngo_user.id and linked_req.status == "open":
            linked_req.status = "fulfilled"

    ngo_org = ngo_user.ngo_profile.organization_name if ngo_user.ngo_profile else ngo_user.full_name
    ngo_phone = ngo_user.ngo_profile.contact_phone if ngo_user.ngo_profile else ngo_user.phone

    # Update or create unique DeliveryAssignment
    try:
        assignment = ensure_tracking_assignment(db, donation, actor=actor)
        prev_status = assignment.current_status
        assignment.ngo_id = ngo_user.id
        assignment.delivery_mode = delivery_mode
        assignment.pickup_notes = notes or assignment.pickup_notes

        if delivery_mode == "self_pickup":
            assignment.delivery_partner_id = None
            assignment.volunteer_name = f"{ngo_org} (Self-Pickup)"
            assignment.volunteer_phone = ngo_phone
            assignment.current_status = "Pickup Scheduled"
            assignment.pickup_scheduled_at = now
            donation.status = "pickup_scheduled"
            db.add(
                DonationStatusHistory(
                    delivery_assignment_id=assignment.id,
                    donation_id=donation.id,
                    status="Donation Accepted",
                    previous_status=prev_status,
                    changed_by_user_id=actor.id,
                    changed_by_name=actor.full_name,
                    notes=notes or f"Accepted by {ngo_org}. Receiver chose self-pickup directly from donor address.",
                )
            )
            db.add(
                DonationStatusHistory(
                    delivery_assignment_id=assignment.id,
                    donation_id=donation.id,
                    status="Pickup Scheduled",
                    previous_status="Donation Accepted",
                    changed_by_user_id=actor.id,
                    changed_by_name=actor.full_name,
                    notes=f"Self-pickup scheduled from: {donation.complete_address} ({donation.pickup_location}). Donor contact: {donation.contact_number}.",
                )
            )
        elif assigned_driver is not None:
            assignment.delivery_partner_id = assigned_driver.id
            assignment.volunteer_name = assigned_driver.full_name
            assignment.volunteer_phone = assigned_driver.phone
            assignment.current_status = "Pickup Scheduled"
            assignment.pickup_scheduled_at = now
            donation.status = "pickup_scheduled"
            db.add(
                DonationStatusHistory(
                    delivery_assignment_id=assignment.id,
                    donation_id=donation.id,
                    status="Donation Accepted",
                    previous_status=prev_status,
                    changed_by_user_id=actor.id,
                    changed_by_name=actor.full_name,
                    notes=notes or f"Accepted for {ngo_org}.",
                )
            )
            db.add(
                DonationStatusHistory(
                    delivery_assignment_id=assignment.id,
                    donation_id=donation.id,
                    status="Pickup Scheduled",
                    previous_status="Donation Accepted",
                    changed_by_user_id=actor.id,
                    changed_by_name=actor.full_name,
                    notes=f"Assigned delivery partner: {assigned_driver.full_name} ({assigned_driver.phone}).",
                )
            )
        else:
            assignment.current_status = "Donation Accepted"
            db.add(
                DonationStatusHistory(
                    delivery_assignment_id=assignment.id,
                    donation_id=donation.id,
                    status="Donation Accepted",
                    previous_status=prev_status,
                    changed_by_user_id=actor.id,
                    changed_by_name=actor.full_name,
                    notes=notes or f"Accepted for {ngo_org}. Delivery partner dispatch opened.",
                )
            )
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate assignment conflict: this donation has already been claimed.",
        ) from exc

    if delivery_mode == "self_pickup":
        create_notification(
            db,
            user_id=donation.donor_id,
            title="Donation Accepted — Receiver Self-Pickup",
            message=f"{ngo_org} ({ngo_phone}) accepted '{donation.food_name}' ({donation.donation_code}) and will pick it up directly from your address.",
            notification_type="accepted",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url=f"/tracking/{donation.id}",
        )
        create_notification(
            db,
            user_id=ngo_user.id,
            title="Confirmed for Self-Pickup",
            message=f"Collect '{donation.food_name}' ({donation.donation_code}) from: {donation.complete_address}, {donation.pickup_location}. Donor phone: {donation.contact_number}.",
            notification_type="accepted",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url=f"/tracking/{donation.id}",
        )
    elif assigned_driver is not None:
        create_notification(
            db,
            user_id=donation.donor_id,
            title="Donation Accepted — Delivery Partner Assigned",
            message=f"{ngo_org} accepted '{donation.food_name}'. Assigned driver: {assigned_driver.full_name} ({assigned_driver.phone}).",
            notification_type="accepted",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url=f"/tracking/{donation.id}",
        )
        create_notification(
            db,
            user_id=ngo_user.id,
            title="Donation Confirmed — Driver Assigned",
            message=f"'{donation.food_name}' is confirmed for {ngo_org}. Driver {assigned_driver.full_name} ({assigned_driver.phone}) will deliver from {donation.complete_address}.",
            notification_type="accepted",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url=f"/tracking/{donation.id}",
        )
        create_notification(
            db,
            user_id=assigned_driver.id,
            title="New Delivery Assigned to You",
            message=f"Pick up '{donation.food_name}' ({donation.available_quantity_kg} kg) from {donation.complete_address} ({donation.contact_number}) for {ngo_org}.",
            notification_type="delivery",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url=f"/tracking/{donation.id}",
        )
    else:
        create_notification(
            db,
            user_id=donation.donor_id,
            title="Donation Accepted by NGO",
            message=f"{ngo_org} accepted '{donation.food_name}' ({donation.donation_code}). Awaiting delivery partner.",
            notification_type="accepted",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url=f"/tracking/{donation.id}",
        )
        create_notification(
            db,
            user_id=ngo_user.id,
            title="Donation Confirmed for Pickup",
            message=f"'{donation.food_name}' ({donation.donation_code}) is locked for {ngo_org}. Pickup address: {donation.complete_address} ({donation.contact_number}).",
            notification_type="accepted",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url=f"/tracking/{donation.id}",
        )
        notify_available_delivery_partners(db, donation, ngo_org)

    log_activity(
        db,
        action="donation.accepted",
        entity_type="donation",
        entity_id=donation.id,
        user=actor,
        details={
            "donation_code": donation.donation_code,
            "ngo_id": ngo_user.id,
            "ngo_org": ngo_org,
            "delivery_mode": delivery_mode,
            "delivery_partner_id": assigned_driver.id if assigned_driver else None,
        },
    )
    realtime.emit_after_commit(
        db,
        "donation_accepted",
        target_user_ids=[donation.donor_id, ngo_user.id] + ([assigned_driver.id] if assigned_driver else []),
        target_roles=["delivery", "admin", "ngo"],
        include_public=True,
        data={
            "donation_id": donation.id,
            "status": donation.status,
            "delivery_mode": delivery_mode,
        },
    )
    return donation


def serialize_donation(
    donation: Donation,
    viewer_lat: Optional[float] = None,
    viewer_lng: Optional[float] = None,
    best_match_score: Optional[float] = None,
) -> DonationOut:
    donor = donation.donor
    donor_prof = donor.donor_profile if donor else None
    donor_summary = None
    if donor:
        donor_summary = DonorSummaryOut(
            id=donor.id,
            full_name=donor.full_name,
            organization_name=donor_prof.organization_name if donor_prof else donor.full_name,
            organization_type=donor_prof.organization_type if donor_prof else "Donor",
            phone=donor_prof.contact_phone if donor_prof else donor.phone,
            city=donor_prof.city if donor_prof else donation.pickup_location,
        )

    distance = None
    if viewer_lat is not None and viewer_lng is not None:
        distance = haversine_km(viewer_lat, viewer_lng, donation.latitude, donation.longitude)

    return DonationOut(
        id=donation.id,
        donation_code=donation.donation_code,
        donor_id=donation.donor_id,
        accepted_ngo_id=donation.accepted_ngo_id,
        food_name=donation.food_name,
        food_category=donation.food_category,
        food_description=donation.food_description,
        available_quantity_kg=donation.available_quantity_kg,
        remaining_quantity_kg=donation.remaining_quantity_kg,
        preparation_date=donation.preparation_date,
        preparation_time=donation.preparation_time,
        expiry_date=donation.expiry_date,
        safe_consumption_deadline=donation.safe_consumption_deadline,
        food_condition=donation.food_condition,
        storage_condition=donation.storage_condition,
        estimated_people_served=donation.estimated_people_served,
        pickup_location=donation.pickup_location,
        complete_address=donation.complete_address,
        latitude=donation.latitude,
        longitude=donation.longitude,
        contact_number=donation.contact_number,
        additional_instructions=donation.additional_instructions,
        is_safe_for_donation=donation.is_safe_for_donation,
        safety_notes=donation.safety_notes,
        status=donation.status,
        images=[UploadedImageOut.model_validate(img) for img in (donation.images or [])],
        donor_summary=donor_summary,
        distance_km=distance,
        best_match_score=best_match_score,
        created_at=donation.created_at,
        updated_at=donation.updated_at,
    )


def serialize_requirement(req: FoodRequirement) -> RequirementOut:
    ngo = req.ngo
    ngo_prof = ngo.ngo_profile if ngo else None
    ngo_summary = None
    if ngo:
        ngo_summary = NGOSummaryOut(
            id=ngo.id,
            full_name=ngo.full_name,
            organization_name=ngo_prof.organization_name if ngo_prof else ngo.full_name,
            focus_area=ngo_prof.focus_area if ngo_prof else "Community Relief",
            phone=ngo_prof.contact_phone if ngo_prof else ngo.phone,
            city=ngo_prof.city if ngo_prof else req.preferred_pickup_location,
        )

    return RequirementOut(
        id=req.id,
        requirement_code=req.requirement_code,
        ngo_id=req.ngo_id,
        required_food_name=req.required_food_name,
        food_category=req.food_category,
        required_quantity_kg=req.required_quantity_kg,
        people_to_feed=req.people_to_feed,
        preferred_pickup_location=req.preferred_pickup_location,
        complete_address=req.complete_address,
        latitude=req.latitude,
        longitude=req.longitude,
        max_distance_km=req.max_distance_km,
        required_delivery_time=req.required_delivery_time,
        additional_requirements=req.additional_requirements,
        status=req.status,
        ngo_summary=ngo_summary,
        created_at=req.created_at,
        updated_at=req.updated_at,
    )


def serialize_match(db: Session, match: MatchResult) -> MatchResultOut:
    donor_prof = match.donor.donor_profile if match.donor else None
    ngo_prof = match.ngo.ngo_profile if match.ngo else None
    existing_req = (
        db.query(DonationRequest)
        .filter(
            DonationRequest.donation_id == match.donation_id,
            DonationRequest.ngo_id == match.ngo_id,
            DonationRequest.status.in_(["pending", "accepted"]),
        )
        .order_by(DonationRequest.created_at.desc())
        .first()
    )
    return MatchResultOut(
        id=match.id,
        donation_id=match.donation_id,
        requirement_id=match.requirement_id,
        ngo_id=match.ngo_id,
        donor_id=match.donor_id,
        overall_score=match.overall_score,
        match_label=match.match_label,  # type: ignore[arg-type]
        category_score=match.category_score,
        quantity_score=match.quantity_score,
        distance_score=match.distance_score,
        freshness_score=match.freshness_score,
        pickup_feasibility_score=match.pickup_feasibility_score,
        distance_km=match.distance_km,
        remaining_safe_hours=match.remaining_safe_hours,
        explanation=match.explanation,
        score_breakdown=match.score_breakdown or {},
        is_eligible=match.is_eligible,
        is_dismissed=match.is_dismissed,
        donation=serialize_donation(match.donation) if match.donation else None,
        requirement=serialize_requirement(match.requirement) if match.requirement else None,
        donor_organization=donor_prof.organization_name if donor_prof else (match.donor.full_name if match.donor else None),
        ngo_organization=ngo_prof.organization_name if ngo_prof else (match.ngo.full_name if match.ngo else None),
        existing_request_status=existing_req.status if existing_req else None,
        created_at=match.created_at,
        updated_at=match.updated_at,
    )


def serialize_request(req: DonationRequest) -> DonationRequestOut:
    donation = req.donation
    donor_prof = req.donor.donor_profile if req.donor else None
    ngo_prof = req.ngo.ngo_profile if req.ngo else None
    return DonationRequestOut(
        id=req.id,
        donation_id=req.donation_id,
        requirement_id=req.requirement_id,
        ngo_id=req.ngo_id,
        donor_id=req.donor_id,
        match_result_id=req.match_result_id,
        requested_quantity_kg=req.requested_quantity_kg,
        proposed_pickup_time=req.proposed_pickup_time,
        message=req.message,
        initiated_by=req.initiated_by,  # type: ignore[arg-type]
        status=req.status,  # type: ignore[arg-type]
        responded_at=req.responded_at,
        created_at=req.created_at,
        updated_at=req.updated_at,
        donation_code=donation.donation_code if donation else None,
        food_name=donation.food_name if donation else None,
        food_category=donation.food_category if donation else None,
        donor_organization=donor_prof.organization_name if donor_prof else (req.donor.full_name if req.donor else None),
        ngo_organization=ngo_prof.organization_name if ngo_prof else (req.ngo.full_name if req.ngo else None),
        pickup_location=donation.pickup_location if donation else None,
        safe_consumption_deadline=donation.safe_consumption_deadline if donation else None,
        match_score=req.match_result.overall_score if req.match_result else None,
    )


def serialize_tracking(assignment: DeliveryAssignment) -> TrackingRecordOut:
    d = assignment.donation
    donor = assignment.donor
    donor_prof = donor.donor_profile if donor else None
    ngo = assignment.ngo
    ngo_prof = ngo.ngo_profile if ngo else None

    return TrackingRecordOut(
        id=assignment.id,
        donation_id=assignment.donation_id,
        donation_code=d.donation_code,
        food_name=d.food_name,
        food_category=d.food_category,
        quantity_kg=d.available_quantity_kg,
        estimated_people_served=d.estimated_people_served,
        donor_id=donor.id,
        donor_name=donor.full_name,
        donor_organization=donor_prof.organization_name if donor_prof else donor.full_name,
        donor_phone=d.contact_number,
        donor_address=d.complete_address,
        donor_latitude=d.latitude,
        donor_longitude=d.longitude,
        ngo_id=ngo.id if ngo else None,
        ngo_name=ngo.full_name if ngo else None,
        ngo_organization=ngo_prof.organization_name if ngo_prof else (ngo.full_name if ngo else None),
        ngo_phone=(ngo_prof.contact_phone if ngo_prof else ngo.phone) if ngo else None,
        ngo_address=(ngo_prof.address if ngo_prof else None) if ngo else None,
        ngo_latitude=(ngo_prof.latitude if ngo_prof else None) if ngo else None,
        ngo_longitude=(ngo_prof.longitude if ngo_prof else None) if ngo else None,
        delivery_partner_id=assignment.delivery_partner_id,
        delivery_mode=assignment.delivery_mode or "partner",
        current_status=assignment.current_status,
        pickup_scheduled_at=assignment.pickup_scheduled_at,
        collected_at=assignment.collected_at,
        delivered_at=assignment.delivered_at,
        completed_at=assignment.completed_at,
        pickup_notes=assignment.pickup_notes,
        delivery_notes=assignment.delivery_notes,
        volunteer_name=assignment.volunteer_name,
        volunteer_phone=assignment.volunteer_phone,
        driver_latitude=assignment.driver_latitude,
        driver_longitude=assignment.driver_longitude,
        driver_speed_kmh=assignment.driver_speed_kmh,
        driver_location_updated_at=assignment.driver_location_updated_at,
        history=[
            StatusHistoryOut(
                id=h.id,
                status=h.status,
                previous_status=h.previous_status,
                changed_by_user_id=h.changed_by_user_id,
                changed_by_name=h.changed_by_name,
                notes=h.notes,
                created_at=h.created_at,
            )
            for h in (assignment.history or [])
        ],
        created_at=assignment.created_at,
        updated_at=assignment.updated_at,
    )


def load_tracking_assignment(db: Session, donation_id: int) -> Optional[DeliveryAssignment]:
    return (
        db.query(DeliveryAssignment)
        .options(
            joinedload(DeliveryAssignment.donation),
            joinedload(DeliveryAssignment.donor).joinedload(User.donor_profile),
            joinedload(DeliveryAssignment.ngo).joinedload(User.ngo_profile),
            joinedload(DeliveryAssignment.delivery_partner).joinedload(User.delivery_profile),
            joinedload(DeliveryAssignment.history),
        )
        .filter(DeliveryAssignment.donation_id == donation_id)
        .first()
    )
