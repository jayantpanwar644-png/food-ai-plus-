import secrets
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.deps import get_current_user, require_roles
from app.core.realtime import realtime
from app.core.security import ensure_utc, utcnow
from app.core.uploads import delete_uploaded_file, validate_and_save_image
from app.database.session import get_db
from app.models.donation import Donation, DonationImage, DonationRequest, MatchResult
from app.models.tracking import DonationStatusHistory
from app.models.user import User
from app.schemas.donation import (
    DonationCancelRequest,
    DonationCreate,
    DonationOut,
    DonationUpdate,
    UploadedImageOut,
)
from app.schemas.matching import DonationRequestAction
from app.services.matching import (
    expire_stale_donations,
    recalculate_matches_for_donation,
)
from app.services.safety import evaluate_food_safety
from app.services.workflow import (
    atomic_accept_donation,
    create_notification,
    ensure_tracking_assignment,
    log_activity,
    serialize_donation,
)


router = APIRouter(prefix="/donations", tags=["Donations"])


def _load_donation(db: Session, donation_id: int) -> Optional[Donation]:
    return (
        db.query(Donation)
        .options(joinedload(Donation.donor).joinedload(User.donor_profile), joinedload(Donation.images))
        .filter(Donation.id == donation_id)
        .first()
    )


def _generate_code(prefix: str) -> str:
    return f"{prefix}-{utcnow().strftime('%Y%m%d')}-{secrets.token_hex(4).upper()}"


def _ngo_best_match_scores(db: Session, ngo_user_id: int, donation_ids: list[int]) -> dict[int, float]:
    if not donation_ids:
        return {}
    rows = (
        db.query(MatchResult.donation_id, MatchResult.overall_score)
        .filter(
            MatchResult.ngo_id == ngo_user_id,
            MatchResult.donation_id.in_(donation_ids),
            MatchResult.is_eligible.is_(True),
            MatchResult.is_dismissed.is_(False),
        )
        .all()
    )
    scores: dict[int, float] = {}
    for did, score in rows:
        if did not in scores or score > scores[did]:
            scores[did] = round(float(score), 1)
    return scores


@router.get("/available", response_model=list[DonationOut])
def list_available_donations_for_receivers(
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles("ngo", "admin")),
    db: Session = Depends(get_db),
):
    """Return ALL eligible, safe, unclaimed available donations across all donors."""
    expire_stale_donations(db)
    db.commit()

    query = (
        db.query(Donation)
        .options(
            joinedload(Donation.donor).joinedload(User.donor_profile),
            joinedload(Donation.images),
        )
        .filter(
            Donation.status == "available",
            Donation.is_safe_for_donation.is_(True),
            Donation.accepted_ngo_id.is_(None),
            Donation.remaining_quantity_kg > 0,
        )
    )
    if category:
        query = query.filter(Donation.food_category == category)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            Donation.food_name.ilike(pattern)
            | Donation.food_description.ilike(pattern)
            | Donation.pickup_location.ilike(pattern)
        )

    donations = query.order_by(Donation.created_at.desc()).all()

    viewer_lat = viewer_lng = None
    best_scores: dict[int, float] = {}
    if current_user.role == "ngo":
        if current_user.ngo_profile:
            viewer_lat = current_user.ngo_profile.latitude
            viewer_lng = current_user.ngo_profile.longitude
        best_scores = _ngo_best_match_scores(db, current_user.id, [d.id for d in donations])

    return [
        serialize_donation(
            d,
            viewer_lat=viewer_lat,
            viewer_lng=viewer_lng,
            best_match_score=best_scores.get(d.id),
        )
        for d in donations
    ]


@router.get("", response_model=list[DonationOut])
def list_donations(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expire_stale_donations(db)
    db.commit()

    query = db.query(Donation).options(
        joinedload(Donation.donor).joinedload(User.donor_profile),
        joinedload(Donation.images),
    )

    if current_user.role == "donor":
        query = query.filter(Donation.donor_id == current_user.id)
    elif current_user.role == "ngo":
        # NGOs see ALL eligible available donations from ALL donors, plus donations they accepted
        if status_filter == "available":
            query = query.filter(
                Donation.status == "available",
                Donation.is_safe_for_donation.is_(True),
                Donation.accepted_ngo_id.is_(None),
                Donation.remaining_quantity_kg > 0,
            )
        else:
            query = query.filter(
                (
                    (Donation.status == "available")
                    & (Donation.is_safe_for_donation.is_(True))
                    & (Donation.accepted_ngo_id.is_(None))
                    & (Donation.remaining_quantity_kg > 0)
                )
                | (Donation.accepted_ngo_id == current_user.id)
            )
    elif current_user.role == "delivery":
        # Delivery partners only see accepted/in-flight donations needing logistics
        query = query.filter(Donation.accepted_ngo_id.is_not(None))
    # Admin sees all

    if status_filter:
        query = query.filter(Donation.status == status_filter)
    if category:
        query = query.filter(Donation.food_category == category)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            Donation.food_name.ilike(pattern)
            | Donation.food_description.ilike(pattern)
            | Donation.pickup_location.ilike(pattern)
        )

    donations = query.order_by(Donation.created_at.desc()).all()

    viewer_lat = viewer_lng = None
    best_scores: dict[int, float] = {}
    if current_user.role == "ngo":
        if current_user.ngo_profile:
            viewer_lat = current_user.ngo_profile.latitude
            viewer_lng = current_user.ngo_profile.longitude
        best_scores = _ngo_best_match_scores(db, current_user.id, [d.id for d in donations])

    return [
        serialize_donation(
            d,
            viewer_lat=viewer_lat,
            viewer_lng=viewer_lng,
            best_match_score=best_scores.get(d.id),
        )
        for d in donations
    ]


@router.post("", response_model=DonationOut, status_code=status.HTTP_201_CREATED)
def create_donation(
    payload: DonationCreate,
    current_user: User = Depends(require_roles("donor")),
    db: Session = Depends(get_db),
):
    deadline_utc = ensure_utc(payload.safe_consumption_deadline)
    if deadline_utc is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid safe consumption deadline.")

    is_safe, target_status, safety_notes = evaluate_food_safety(
        preparation_date=payload.preparation_date,
        preparation_time=payload.preparation_time,
        expiry_date=payload.expiry_date,
        safe_consumption_deadline=deadline_utc,
        food_condition=payload.food_condition,
        storage_condition=payload.storage_condition,
    )
    if not is_safe:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=safety_notes)

    donation = Donation(
        donation_code=_generate_code("DON"),
        donor_id=current_user.id,
        food_name=payload.food_name.strip(),
        food_category=payload.food_category,
        food_description=payload.food_description.strip(),
        available_quantity_kg=payload.available_quantity_kg,
        remaining_quantity_kg=payload.available_quantity_kg,
        preparation_date=payload.preparation_date,
        preparation_time=payload.preparation_time[:5],
        expiry_date=payload.expiry_date,
        safe_consumption_deadline=deadline_utc,
        food_condition=payload.food_condition,
        storage_condition=payload.storage_condition,
        estimated_people_served=payload.estimated_people_served,
        pickup_location=payload.pickup_location.strip(),
        complete_address=payload.complete_address.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        contact_number=payload.contact_number.strip(),
        additional_instructions=payload.additional_instructions.strip() if payload.additional_instructions else None,
        is_safe_for_donation=is_safe,
        safety_notes=safety_notes,
        status=target_status,
    )
    db.add(donation)
    db.flush()

    ensure_tracking_assignment(db, donation, actor=current_user)
    _total, eligible = recalculate_matches_for_donation(db, donation)

    if eligible > 0:
        create_notification(
            db,
            user_id=current_user.id,
            title="AI Matches Found for Your Donation",
            message=f"'{donation.food_name}' matched with {eligible} open NGO requirement(s).",
            notification_type="match",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url="/matches",
        )

    # Notify matched NGOs with score, and also notify other active NGOs so receivers
    # who haven't posted a requirement yet still see newly available donations immediately.
    matched_rows = (
        db.query(MatchResult)
        .filter(MatchResult.donation_id == donation.id, MatchResult.is_eligible.is_(True))
        .all()
    )
    notified_ngos: set[int] = set()
    for m in matched_rows:
        if m.ngo_id in notified_ngos:
            continue
        notified_ngos.add(m.ngo_id)
        create_notification(
            db,
            user_id=m.ngo_id,
            title=f"New {m.overall_score:.0f}% Food Match Nearby",
            message=f"{donation.food_name} ({donation.available_quantity_kg} kg) in {donation.pickup_location} matched your requirement.",
            notification_type="match",
            related_entity_type="match",
            related_entity_id=m.id,
            link_url="/matches",
        )

    other_ngos = db.query(User).filter(User.role == "ngo", User.is_active.is_(True)).all()
    for ngo_user in other_ngos:
        if ngo_user.id in notified_ngos:
            continue
        create_notification(
            db,
            user_id=ngo_user.id,
            title="New Surplus Food Available",
            message=f"{donation.food_name} ({donation.available_quantity_kg} kg, {donation.food_category}) is available for pickup in {donation.pickup_location}.",
            notification_type="donation",
            related_entity_type="donation",
            related_entity_id=donation.id,
            link_url="/ngo/receive",
        )

    log_activity(
        db,
        action="donation.created",
        entity_type="donation",
        entity_id=donation.id,
        user=current_user,
        details={"donation_code": donation.donation_code, "eligible_matches": eligible},
    )
    db.commit()
    realtime.emit(
        "donation_created",
        target_user_ids=[current_user.id],
        target_roles=["ngo", "admin"],
        include_public=True,
        data={"donation_id": donation.id, "eligible_matches": eligible},
    )
    return serialize_donation(_load_donation(db, donation.id))


@router.get("/{donation_id}", response_model=DonationOut)
def get_donation(
    donation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expire_stale_donations(db)
    db.commit()

    donation = _load_donation(db, donation_id)
    if not donation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")

    if current_user.role == "donor" and donation.donor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only view your own donations.")
    if current_user.role == "ngo" and donation.status != "available" and donation.accepted_ngo_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This donation is not available to your account.")

    viewer_lat = viewer_lng = None
    best_score = None
    if current_user.role == "ngo":
        if current_user.ngo_profile:
            viewer_lat = current_user.ngo_profile.latitude
            viewer_lng = current_user.ngo_profile.longitude
        best_score = _ngo_best_match_scores(db, current_user.id, [donation.id]).get(donation.id)

    return serialize_donation(
        donation,
        viewer_lat=viewer_lat,
        viewer_lng=viewer_lng,
        best_match_score=best_score,
    )


@router.put("/{donation_id}", response_model=DonationOut)
def update_donation(
    donation_id: int,
    payload: DonationUpdate,
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
):
    donation = _load_donation(db, donation_id)
    if not donation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")
    if current_user.role != "admin" and donation.donor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only edit your own donations.")
    if donation.status != "available":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot edit donation while status is '{donation.status}'. Only 'available' donations can be edited.",
        )

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        if isinstance(value, str):
            value = value.strip()
        if field == "preparation_time" and value:
            value = value[:5]
        setattr(donation, field, value)

    if "available_quantity_kg" in updates:
        donation.remaining_quantity_kg = donation.available_quantity_kg

    deadline_utc = ensure_utc(donation.safe_consumption_deadline)
    is_safe, target_status, safety_notes = evaluate_food_safety(
        preparation_date=donation.preparation_date,
        preparation_time=donation.preparation_time,
        expiry_date=donation.expiry_date,
        safe_consumption_deadline=deadline_utc,
        food_condition=donation.food_condition,
        storage_condition=donation.storage_condition,
    )
    if not is_safe:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=safety_notes)

    donation.is_safe_for_donation = is_safe
    donation.safety_notes = safety_notes
    donation.status = target_status
    donation.safe_consumption_deadline = deadline_utc

    recalculate_matches_for_donation(db, donation)
    log_activity(
        db,
        action="donation.updated",
        entity_type="donation",
        entity_id=donation.id,
        user=current_user,
        details={"updated_fields": list(updates.keys())},
    )
    db.commit()
    realtime.emit(
        "donation_updated",
        target_user_ids=[donation.donor_id],
        target_roles=["ngo", "admin"],
        include_public=True,
        data={"donation_id": donation.id},
    )
    return serialize_donation(_load_donation(db, donation.id))


@router.post("/{donation_id}/cancel", response_model=DonationOut)
def cancel_donation(
    donation_id: int,
    payload: DonationCancelRequest | None = None,
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
):
    donation = _load_donation(db, donation_id)
    if not donation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")
    if current_user.role != "admin" and donation.donor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only cancel your own donations.")
    if donation.status in {"collected", "delivered", "completed", "cancelled"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel donation when status is '{donation.status}'.",
        )

    reason = (payload.reason.strip() if payload and payload.reason else None) or "Cancelled by donor."
    donation.status = "cancelled"
    donation.remaining_quantity_kg = 0.0
    donation.is_safe_for_donation = False

    db.query(MatchResult).filter(MatchResult.donation_id == donation.id).update(
        {"is_eligible": False}, synchronize_session=False
    )

    pending_reqs = (
        db.query(DonationRequest)
        .filter(DonationRequest.donation_id == donation.id, DonationRequest.status == "pending")
        .all()
    )
    for req in pending_reqs:
        req.status = "cancelled"
        req.responded_at = utcnow()
        create_notification(
            db,
            user_id=req.ngo_id,
            title="Donation Cancelled",
            message=f"'{donation.food_name}' ({donation.donation_code}) was cancelled. Reason: {reason}",
            notification_type="warning",
            related_entity_type="donation",
            related_entity_id=donation.id,
        )

    if donation.accepted_ngo_id:
        create_notification(
            db,
            user_id=donation.accepted_ngo_id,
            title="Accepted Donation Cancelled",
            message=f"'{donation.food_name}' ({donation.donation_code}) was cancelled. Reason: {reason}",
            notification_type="warning",
            related_entity_type="donation",
            related_entity_id=donation.id,
        )

    assignment = ensure_tracking_assignment(db, donation, actor=current_user)
    prev = assignment.current_status
    assignment.current_status = "Donation Cancelled"
    db.add(
        DonationStatusHistory(
            delivery_assignment_id=assignment.id,
            donation_id=donation.id,
            status="Donation Cancelled",
            previous_status=prev,
            changed_by_user_id=current_user.id,
            changed_by_name=current_user.full_name,
            notes=reason,
        )
    )
    log_activity(
        db,
        action="donation.cancelled",
        entity_type="donation",
        entity_id=donation.id,
        user=current_user,
        details={"reason": reason},
    )
    db.commit()
    realtime.emit(
        "donation_cancelled",
        target_user_ids=[donation.donor_id] + ([donation.accepted_ngo_id] if donation.accepted_ngo_id else []),
        target_roles=["ngo", "delivery", "admin"],
        include_public=True,
        data={"donation_id": donation.id},
    )
    return serialize_donation(_load_donation(db, donation.id))


@router.delete("/{donation_id}")
def delete_donation(
    donation_id: int,
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
):
    donation = _load_donation(db, donation_id)
    if not donation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")
    if current_user.role != "admin" and donation.donor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only delete your own donations.")
    if donation.status not in {"available", "cancelled", "expired", "unsafe"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only unaccepted, cancelled, expired, or unsafe donations can be deleted.",
        )

    for img in donation.images:
        delete_uploaded_file(img.file_url)

    code = donation.donation_code
    db.delete(donation)
    log_activity(
        db,
        action="donation.deleted",
        entity_type="donation",
        entity_id=donation_id,
        user=current_user,
        details={"donation_code": code},
    )
    db.commit()
    realtime.emit(
        "donation_deleted",
        target_roles=["ngo", "admin"],
        include_public=True,
        data={"donation_id": donation_id},
    )
    return {"message": f"Donation {code} deleted successfully."}


@router.post("/{donation_id}/accept", response_model=DonationOut)
def accept_donation_directly(
    donation_id: int,
    payload: DonationRequestAction | None = None,
    requirement_id: Optional[int] = Query(default=None),
    current_user: User = Depends(require_roles("ngo")),
    db: Session = Depends(get_db),
):
    """NGO directly accepts an available donation using atomic anti-double-booking protection."""
    expire_stale_donations(db)
    atomic_accept_donation(
        db,
        donation_id=donation_id,
        ngo_user=current_user,
        actor=current_user,
        requirement_id=requirement_id,
        notes=payload.notes if payload else None,
        delivery_mode=payload.delivery_mode if payload else "partner",
        delivery_partner_id=payload.delivery_partner_id if payload else None,
    )
    db.commit()
    return serialize_donation(_load_donation(db, donation_id))


@router.post("/{donation_id}/images", response_model=list[UploadedImageOut], status_code=status.HTTP_201_CREATED)
async def upload_donation_images(
    donation_id: int,
    files: list[UploadFile] = File(...),
    current_user: User = Depends(require_roles("donor", "admin")),
    db: Session = Depends(get_db),
):
    donation = _load_donation(db, donation_id)
    if not donation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")
    if current_user.role != "admin" and donation.donor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only upload images to your own donations.")

    existing_count = len(donation.images)
    if existing_count + len(files) > settings.MAX_FILES_PER_DONATION:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {settings.MAX_FILES_PER_DONATION} images allowed per donation.",
        )

    created_records: list[DonationImage] = []
    for idx, f in enumerate(files):
        original_name, public_url, mime, size = await validate_and_save_image(f, subfolder="donations")
        record = DonationImage(
            donation_id=donation.id,
            file_name=original_name,
            file_url=public_url,
            storage_provider="local",
            content_type=mime,
            file_size_bytes=size,
            is_primary=(existing_count == 0 and idx == 0),
        )
        db.add(record)
        created_records.append(record)

    db.commit()
    for r in created_records:
        db.refresh(r)
    realtime.emit(
        "donation_updated",
        target_user_ids=[donation.donor_id],
        target_roles=["ngo", "admin"],
        data={"donation_id": donation.id, "images_added": len(created_records)},
    )
    return [UploadedImageOut.model_validate(r) for r in created_records]
