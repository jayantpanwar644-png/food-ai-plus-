from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, update
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.core.realtime import realtime
from app.core.security import utcnow
from app.database.session import get_db
from app.models.donation import Donation
from app.models.tracking import DeliveryAssignment, DonationStatusHistory
from app.models.user import DeliveryProfile, User
from app.schemas.tracking import (
    AvailableDeliveryPartnerOut,
    DeliveryMethodUpdate,
    DriverLocationUpdate,
    TrackingRecordOut,
    TrackingStatusUpdate,
)
from app.services.matching import haversine_km
from app.services.workflow import (
    STAGE_TO_DONATION_STATUS,
    STAGES,
    create_notification,
    load_tracking_assignment,
    log_activity,
    serialize_tracking,
)


router = APIRouter(prefix="/tracking", tags=["Tracking & Deliveries"])
deliveries_router = APIRouter(prefix="/deliveries", tags=["Deliveries"])


def _query_visible_assignments(db: Session, current_user: User):
    q = db.query(DeliveryAssignment).options(
        joinedload(DeliveryAssignment.donation),
        joinedload(DeliveryAssignment.donor).joinedload(User.donor_profile),
        joinedload(DeliveryAssignment.ngo).joinedload(User.ngo_profile),
        joinedload(DeliveryAssignment.delivery_partner).joinedload(User.delivery_profile),
        joinedload(DeliveryAssignment.history),
    )
    if current_user.role == "donor":
        q = q.filter(DeliveryAssignment.donor_id == current_user.id)
    elif current_user.role == "ngo":
        q = q.filter(DeliveryAssignment.ngo_id == current_user.id)
    elif current_user.role == "delivery":
        q = q.filter(
            or_(
                DeliveryAssignment.delivery_partner_id == current_user.id,
                (
                    DeliveryAssignment.ngo_id.is_not(None)
                    & DeliveryAssignment.delivery_partner_id.is_(None)
                    & (DeliveryAssignment.delivery_mode == "partner")
                    & DeliveryAssignment.current_status.in_(["Donation Accepted", "Pickup Scheduled"])
                ),
            )
        )
    # Admin sees all
    return q.order_by(DeliveryAssignment.updated_at.desc())


@router.get("", response_model=list[TrackingRecordOut])
def list_tracking(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = _query_visible_assignments(db, current_user).all()
    return [serialize_tracking(r) for r in rows]


@router.get("/partners", response_model=list[AvailableDeliveryPartnerOut])
def list_available_delivery_partners(
    donation_id: Optional[int] = Query(default=None),
    _current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    """Return real registered, active, available delivery partners from the database."""
    ref_lat = ref_lng = None
    if donation_id is not None:
        don = db.query(Donation).filter(Donation.id == donation_id).first()
        if don:
            ref_lat, ref_lng = don.latitude, don.longitude

    rows = (
        db.query(User, DeliveryProfile)
        .join(DeliveryProfile, DeliveryProfile.user_id == User.id)
        .filter(
            User.role == "delivery",
            User.is_active.is_(True),
            DeliveryProfile.is_available.is_(True),
        )
        .all()
    )

    result: list[AvailableDeliveryPartnerOut] = []
    for u, prof in rows:
        dist = None
        if ref_lat is not None and ref_lng is not None and prof.latitude is not None and prof.longitude is not None:
            dist = haversine_km(ref_lat, ref_lng, prof.latitude, prof.longitude)
        result.append(
            AvailableDeliveryPartnerOut(
                id=u.id,
                full_name=u.full_name,
                phone=u.phone,
                vehicle_type=prof.vehicle_type,
                vehicle_number=prof.vehicle_number,
                city=prof.city,
                is_available=prof.is_available,
                verified=prof.verified,
                distance_km=dist,
            )
        )

    result.sort(key=lambda p: (p.distance_km is None, p.distance_km or 0.0, p.full_name.lower()))
    return result


@router.get("/{donation_id}", response_model=TrackingRecordOut)
def get_tracking(
    donation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assignment = load_tracking_assignment(db, donation_id)
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tracking record not found.")

    if current_user.role == "donor" and assignment.donor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == "ngo" and assignment.ngo_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == "delivery":
        is_open_job = (
            assignment.ngo_id is not None
            and assignment.delivery_partner_id is None
            and assignment.delivery_mode == "partner"
        )
        if not is_open_job and assignment.delivery_partner_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This delivery is assigned to another partner.")

    return serialize_tracking(assignment)


@router.post("/{donation_id}/claim", response_model=TrackingRecordOut)
def claim_delivery(
    donation_id: int,
    current_user: User = Depends(require_roles("delivery")),
    db: Session = Depends(get_db),
):
    query = db.query(DeliveryAssignment).filter(DeliveryAssignment.donation_id == donation_id)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        query = query.with_for_update()

    assignment = query.first()
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery job not found.")
    if assignment.ngo_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot claim delivery before an NGO has accepted this donation.",
        )
    if assignment.delivery_mode == "self_pickup":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This donation is set to receiver self-pickup and does not require a delivery partner.",
        )
    if assignment.current_status not in {"Donation Accepted", "Pickup Scheduled"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Delivery job is no longer open for claiming (status: {assignment.current_status}).",
        )
    if assignment.delivery_partner_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This delivery job has already been claimed by another delivery partner.",
        )

    now = utcnow()
    # Atomic compare-and-swap claim
    res = db.execute(
        update(DeliveryAssignment)
        .where(
            DeliveryAssignment.id == assignment.id,
            DeliveryAssignment.delivery_partner_id.is_(None),
            DeliveryAssignment.delivery_mode == "partner",
            DeliveryAssignment.ngo_id.is_not(None),
        )
        .values(
            delivery_partner_id=current_user.id,
            volunteer_name=current_user.full_name,
            volunteer_phone=current_user.phone,
            current_status="Pickup Scheduled",
            pickup_scheduled_at=now,
            updated_at=now,
        )
    )
    if res.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This delivery job was just claimed by another partner.",
        )

    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    if donation:
        donation.status = "pickup_scheduled"

    db.add(
        DonationStatusHistory(
            delivery_assignment_id=assignment.id,
            donation_id=donation_id,
            status="Pickup Scheduled",
            previous_status=assignment.current_status,
            changed_by_user_id=current_user.id,
            changed_by_name=current_user.full_name,
            notes=f"Delivery partner {current_user.full_name} accepted the pickup assignment.",
        )
    )

    for target_id in (assignment.donor_id, assignment.ngo_id):
        if target_id:
            create_notification(
                db,
                user_id=target_id,
                title="Delivery Partner Assigned",
                message=f"{current_user.full_name} ({current_user.phone}) accepted the pickup for donation #{donation_id}.",
                notification_type="delivery",
                related_entity_type="donation",
                related_entity_id=donation_id,
                link_url=f"/tracking/{donation_id}",
            )

    log_activity(
        db,
        action="delivery.claimed",
        entity_type="delivery_assignment",
        entity_id=assignment.id,
        user=current_user,
        details={"donation_id": donation_id},
    )
    db.commit()
    realtime.emit(
        "delivery_claimed",
        target_user_ids=[assignment.donor_id, assignment.ngo_id] if assignment.ngo_id else [assignment.donor_id],
        target_roles=["delivery", "admin"],
        data={"donation_id": donation_id, "status": "Pickup Scheduled"},
    )
    return serialize_tracking(load_tracking_assignment(db, donation_id))


def _can_advance_stage(user: User, assignment: DeliveryAssignment, target_stage: str) -> tuple[bool, str]:
    if user.role == "admin":
        return True, ""
    is_self_pickup = assignment.delivery_mode == "self_pickup"
    if target_stage == "Pickup Scheduled":
        if user.role == "delivery" and assignment.delivery_partner_id == user.id:
            return True, ""
        if user.role in {"donor", "ngo"} and user.id in {assignment.donor_id, assignment.ngo_id}:
            return True, ""
        return False, "Only the assigned delivery partner, donor, or NGO can schedule pickup."
    if target_stage in {"Food Collected", "Food Delivered"}:
        if user.role == "delivery" and assignment.delivery_partner_id == user.id:
            return True, ""
        if is_self_pickup and user.role == "ngo" and assignment.ngo_id == user.id:
            return True, ""
        return (
            False,
            "Only the assigned delivery partner (or the receiving NGO for self-pickup) can mark food as collected or delivered.",
        )
    if target_stage == "Donation Completed":
        if user.role == "delivery" and assignment.delivery_partner_id == user.id:
            return True, ""
        if user.role == "ngo" and assignment.ngo_id == user.id:
            return True, ""
        return False, "Only the assigned delivery partner, receiving NGO, or admin can complete the donation."
    return False, "Invalid lifecycle transition requested."


@router.put("/{donation_id}/status", response_model=TrackingRecordOut)
def update_tracking_status(
    donation_id: int,
    payload: TrackingStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assignment = db.query(DeliveryAssignment).filter(DeliveryAssignment.donation_id == donation_id).first()
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tracking record not found.")

    if assignment.ngo_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot advance tracking until an NGO accepts this donation.",
        )
    if assignment.current_status == "Donation Cancelled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot update status of a cancelled donation.",
        )

    allowed, reason = _can_advance_stage(current_user, assignment, payload.status)
    if not allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=reason)

    try:
        current_idx = STAGES.index(assignment.current_status)
        target_idx = STAGES.index(payload.status)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported status transition.") from exc

    if target_idx <= current_idx:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot move backward from '{assignment.current_status}' to '{payload.status}'.",
        )
    if target_idx != current_idx + 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid step: expected '{STAGES[current_idx + 1]}' after '{assignment.current_status}'.",
        )

    now = utcnow()
    prev_status = assignment.current_status
    assignment.current_status = payload.status
    if payload.volunteer_name:
        assignment.volunteer_name = payload.volunteer_name.strip()
    if payload.volunteer_phone:
        assignment.volunteer_phone = payload.volunteer_phone.strip()

    if payload.status == "Pickup Scheduled":
        assignment.pickup_scheduled_at = now
        if payload.notes:
            assignment.pickup_notes = payload.notes.strip()
    elif payload.status == "Food Collected":
        assignment.collected_at = now
        if payload.notes:
            assignment.pickup_notes = payload.notes.strip()
    elif payload.status == "Food Delivered":
        assignment.delivered_at = now
        if payload.notes:
            assignment.delivery_notes = payload.notes.strip()
    elif payload.status == "Donation Completed":
        assignment.completed_at = now
        if payload.notes:
            assignment.delivery_notes = payload.notes.strip()

    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    if donation:
        donation.status = STAGE_TO_DONATION_STATUS[payload.status]

    db.add(
        DonationStatusHistory(
            delivery_assignment_id=assignment.id,
            donation_id=donation_id,
            status=payload.status,
            previous_status=prev_status,
            changed_by_user_id=current_user.id,
            changed_by_name=current_user.full_name,
            notes=payload.notes.strip() if payload.notes else f"Status advanced to {payload.status}.",
        )
    )

    recipients = {assignment.donor_id, assignment.ngo_id, assignment.delivery_partner_id}
    recipients.discard(None)
    recipients.discard(current_user.id)
    for uid in recipients:
        create_notification(
            db,
            user_id=uid,
            title=f"Delivery Update: {payload.status}",
            message=f"{donation.food_name if donation else f'Donation #{donation_id}'} is now marked '{payload.status}'.",
            notification_type="delivery",
            related_entity_type="donation",
            related_entity_id=donation_id,
            link_url=f"/tracking/{donation_id}",
        )

    log_activity(
        db,
        action="delivery.status_updated",
        entity_type="delivery_assignment",
        entity_id=assignment.id,
        user=current_user,
        details={"donation_id": donation_id, "from": prev_status, "to": payload.status},
    )
    db.commit()
    realtime.emit(
        "delivery_status_updated",
        target_user_ids=[uid for uid in (assignment.donor_id, assignment.ngo_id, assignment.delivery_partner_id) if uid],
        target_roles=["admin"],
        include_public=(payload.status == "Donation Completed"),
        data={"donation_id": donation_id, "status": payload.status},
    )
    return serialize_tracking(load_tracking_assignment(db, donation_id))


@router.put("/{donation_id}/location", response_model=TrackingRecordOut)
def update_driver_location(
    donation_id: int,
    payload: DriverLocationUpdate,
    current_user: User = Depends(require_roles("delivery", "admin")),
    db: Session = Depends(get_db),
):
    """Persist a real GPS position update from the assigned delivery partner and push it live."""
    assignment = db.query(DeliveryAssignment).filter(DeliveryAssignment.donation_id == donation_id).first()
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tracking record not found.")
    if current_user.role != "admin" and assignment.delivery_partner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the assigned delivery partner can broadcast live GPS location for this delivery.",
        )
    if assignment.current_status in {"Donation Completed", "Donation Cancelled"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot update live location for a completed or cancelled delivery.",
        )

    now = utcnow()
    assignment.driver_latitude = round(payload.latitude, 6)
    assignment.driver_longitude = round(payload.longitude, 6)
    assignment.driver_speed_kmh = round(payload.speed_kmh, 1) if payload.speed_kmh is not None else None
    assignment.driver_location_updated_at = now
    assignment.updated_at = now
    db.commit()

    recipients = [uid for uid in (assignment.donor_id, assignment.ngo_id, assignment.delivery_partner_id) if uid]
    realtime.emit(
        "driver_location_updated",
        target_user_ids=recipients,
        target_roles=["admin"],
        data={
            "donation_id": donation_id,
            "driver_latitude": assignment.driver_latitude,
            "driver_longitude": assignment.driver_longitude,
            "driver_speed_kmh": assignment.driver_speed_kmh,
            "driver_location_updated_at": now.isoformat(),
        },
    )
    return serialize_tracking(load_tracking_assignment(db, donation_id))


@router.put("/{donation_id}/delivery-method", response_model=TrackingRecordOut)
def update_delivery_method(
    donation_id: int,
    payload: DeliveryMethodUpdate,
    current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    """Switch between receiver self-pickup and delivery partner (or assign an available partner)."""
    assignment = db.query(DeliveryAssignment).filter(DeliveryAssignment.donation_id == donation_id).first()
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tracking record not found.")
    if current_user.role != "admin" and current_user.id not in {assignment.donor_id, assignment.ngo_id}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if assignment.ngo_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Donation has not been accepted by an NGO yet.")
    if assignment.current_status in {"Food Collected", "Food Delivered", "Donation Completed", "Donation Cancelled"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot change delivery method while status is '{assignment.current_status}'.",
        )

    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    ngo_user = db.query(User).options(joinedload(User.ngo_profile)).filter(User.id == assignment.ngo_id).first()
    ngo_org = ngo_user.ngo_profile.organization_name if (ngo_user and ngo_user.ngo_profile) else (ngo_user.full_name if ngo_user else "NGO")
    ngo_phone = ngo_user.ngo_profile.contact_phone if (ngo_user and ngo_user.ngo_profile) else (ngo_user.phone if ngo_user else "")
    now = utcnow()
    prev_status = assignment.current_status
    prev_driver_id = assignment.delivery_partner_id
    driver_user: Optional[User] = None

    if payload.delivery_mode == "self_pickup":
        assignment.delivery_mode = "self_pickup"
        assignment.delivery_partner_id = None
        assignment.volunteer_name = f"{ngo_org} (Self-Pickup)"
        assignment.volunteer_phone = ngo_phone
        if prev_driver_id is not None:
            assignment.driver_latitude = None
            assignment.driver_longitude = None
            assignment.driver_speed_kmh = None
            assignment.driver_location_updated_at = None
        if assignment.current_status == "Donation Accepted":
            assignment.current_status = "Pickup Scheduled"
            assignment.pickup_scheduled_at = now
            if donation:
                donation.status = "pickup_scheduled"
        note_text = payload.notes or f"Switched to receiver self-pickup. Collect directly from {donation.complete_address if donation else 'donor address'}."
    else:
        assignment.delivery_mode = "partner"
        if payload.delivery_partner_id is not None:
            driver_user = (
                db.query(User)
                .options(joinedload(User.delivery_profile))
                .join(DeliveryProfile, DeliveryProfile.user_id == User.id)
                .filter(
                    User.id == payload.delivery_partner_id,
                    User.role == "delivery",
                    User.is_active.is_(True),
                    DeliveryProfile.is_available.is_(True),
                )
                .first()
            )
            if not driver_user:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Selected delivery partner is unavailable.",
                )
            if prev_driver_id is not None and prev_driver_id != driver_user.id:
                assignment.driver_latitude = None
                assignment.driver_longitude = None
                assignment.driver_speed_kmh = None
                assignment.driver_location_updated_at = None
            assignment.delivery_partner_id = driver_user.id
            assignment.volunteer_name = driver_user.full_name
            assignment.volunteer_phone = driver_user.phone
            if assignment.current_status == "Donation Accepted":
                assignment.current_status = "Pickup Scheduled"
                assignment.pickup_scheduled_at = now
                if donation:
                    donation.status = "pickup_scheduled"
            note_text = payload.notes or f"Assigned delivery partner {driver_user.full_name} ({driver_user.phone})."
        else:
            if prev_driver_id is not None:
                assignment.driver_latitude = None
                assignment.driver_longitude = None
                assignment.driver_speed_kmh = None
                assignment.driver_location_updated_at = None
            assignment.delivery_partner_id = None
            assignment.volunteer_name = None
            assignment.volunteer_phone = None
            note_text = payload.notes or "Opened for any available registered delivery partner."

    db.add(
        DonationStatusHistory(
            delivery_assignment_id=assignment.id,
            donation_id=donation_id,
            status=assignment.current_status,
            previous_status=prev_status,
            changed_by_user_id=current_user.id,
            changed_by_name=current_user.full_name,
            notes=note_text,
        )
    )

    if prev_driver_id is not None and prev_driver_id != (driver_user.id if driver_user else None):
        create_notification(
            db,
            user_id=prev_driver_id,
            title="Delivery Assignment Updated",
            message=f"You are no longer assigned to '{donation.food_name if donation else f'Donation #{donation_id}'}'.",
            notification_type="delivery",
            related_entity_type="donation",
            related_entity_id=donation_id,
            link_url=f"/tracking/{donation_id}",
        )
    if driver_user:
        create_notification(
            db,
            user_id=driver_user.id,
            title="New Delivery Assigned to You",
            message=f"Pick up '{donation.food_name if donation else f'Donation #{donation_id}'}' from {donation.complete_address if donation else 'donor'} for {ngo_org}.",
            notification_type="delivery",
            related_entity_type="donation",
            related_entity_id=donation_id,
            link_url=f"/tracking/{donation_id}",
        )
    for uid in {assignment.donor_id, assignment.ngo_id} - {current_user.id}:
        if uid:
            create_notification(
                db,
                user_id=uid,
                title="Delivery Method Updated",
                message=note_text,
                notification_type="delivery",
                related_entity_type="donation",
                related_entity_id=donation_id,
                link_url=f"/tracking/{donation_id}",
            )

    db.commit()
    realtime_targets = {assignment.donor_id, assignment.ngo_id, assignment.delivery_partner_id, prev_driver_id}
    realtime.emit(
        "delivery_status_updated",
        target_user_ids=[uid for uid in realtime_targets if uid],
        target_roles=["delivery", "admin"],
        data={"donation_id": donation_id, "delivery_mode": assignment.delivery_mode},
    )
    return serialize_tracking(load_tracking_assignment(db, donation_id))


# Clean REST aliases under /api/deliveries
@deliveries_router.get("/partners", response_model=list[AvailableDeliveryPartnerOut])
def list_available_delivery_partners_alias(
    donation_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    return list_available_delivery_partners(donation_id=donation_id, _current_user=current_user, db=db)


@deliveries_router.get("", response_model=list[TrackingRecordOut])
def list_deliveries_alias(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return list_tracking(current_user=current_user, db=db)


@deliveries_router.get("/available", response_model=list[TrackingRecordOut])
def list_available_deliveries(
    _current_user: User = Depends(require_roles("delivery", "admin")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(DeliveryAssignment)
        .options(
            joinedload(DeliveryAssignment.donation),
            joinedload(DeliveryAssignment.donor).joinedload(User.donor_profile),
            joinedload(DeliveryAssignment.ngo).joinedload(User.ngo_profile),
            joinedload(DeliveryAssignment.history),
        )
        .filter(
            DeliveryAssignment.ngo_id.is_not(None),
            DeliveryAssignment.delivery_partner_id.is_(None),
            DeliveryAssignment.delivery_mode == "partner",
            DeliveryAssignment.current_status.in_(["Donation Accepted", "Pickup Scheduled"]),
        )
        .order_by(DeliveryAssignment.updated_at.desc())
        .all()
    )
    return [serialize_tracking(r) for r in rows]


@deliveries_router.get("/history", response_model=list[TrackingRecordOut])
def list_delivery_history(
    current_user: User = Depends(require_roles("delivery", "admin")),
    db: Session = Depends(get_db),
):
    q = db.query(DeliveryAssignment).options(
        joinedload(DeliveryAssignment.donation),
        joinedload(DeliveryAssignment.donor).joinedload(User.donor_profile),
        joinedload(DeliveryAssignment.ngo).joinedload(User.ngo_profile),
        joinedload(DeliveryAssignment.history),
    )
    if current_user.role == "delivery":
        q = q.filter(DeliveryAssignment.delivery_partner_id == current_user.id)
    rows = q.filter(DeliveryAssignment.current_status == "Donation Completed").order_by(
        DeliveryAssignment.completed_at.desc()
    ).all()
    return [serialize_tracking(r) for r in rows]


@deliveries_router.post("/{donation_id}/claim", response_model=TrackingRecordOut)
def claim_delivery_alias(
    donation_id: int,
    current_user: User = Depends(require_roles("delivery")),
    db: Session = Depends(get_db),
):
    return claim_delivery(donation_id=donation_id, current_user=current_user, db=db)


@deliveries_router.put("/{donation_id}/status", response_model=TrackingRecordOut)
def update_delivery_status_alias(
    donation_id: int,
    payload: TrackingStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return update_tracking_status(donation_id=donation_id, payload=payload, current_user=current_user, db=db)


@deliveries_router.put("/{donation_id}/location", response_model=TrackingRecordOut)
def update_delivery_location_alias(
    donation_id: int,
    payload: DriverLocationUpdate,
    current_user: User = Depends(require_roles("delivery", "admin")),
    db: Session = Depends(get_db),
):
    return update_driver_location(donation_id=donation_id, payload=payload, current_user=current_user, db=db)


@deliveries_router.put("/{donation_id}/delivery-method", response_model=TrackingRecordOut)
def update_delivery_method_alias(
    donation_id: int,
    payload: DeliveryMethodUpdate,
    current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    return update_delivery_method(donation_id=donation_id, payload=payload, current_user=current_user, db=db)
