from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import require_roles
from app.core.realtime import realtime
from app.core.security import ensure_utc, utcnow
from app.database.session import get_db
from app.models.donation import Donation, DonationRequest, FoodRequirement, MatchResult
from app.models.user import User
from app.schemas.matching import (
    DonationRequestAction,
    DonationRequestCreate,
    DonationRequestOut,
)
from app.services.matching import expire_stale_donations
from app.services.workflow import (
    atomic_accept_donation,
    create_notification,
    log_activity,
    serialize_request,
)


router = APIRouter(prefix="/requests", tags=["Donation Requests"])


def _load_req(db: Session, req_id: int) -> Optional[DonationRequest]:
    return (
        db.query(DonationRequest)
        .options(
            joinedload(DonationRequest.donation),
            joinedload(DonationRequest.donor).joinedload(User.donor_profile),
            joinedload(DonationRequest.ngo).joinedload(User.ngo_profile),
            joinedload(DonationRequest.match_result),
        )
        .filter(DonationRequest.id == req_id)
        .first()
    )


@router.get("", response_model=list[DonationRequestOut])
def list_requests(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    query = db.query(DonationRequest).options(
        joinedload(DonationRequest.donation),
        joinedload(DonationRequest.donor).joinedload(User.donor_profile),
        joinedload(DonationRequest.ngo).joinedload(User.ngo_profile),
        joinedload(DonationRequest.match_result),
    )
    if current_user.role == "donor":
        query = query.filter(DonationRequest.donor_id == current_user.id)
    elif current_user.role == "ngo":
        query = query.filter(DonationRequest.ngo_id == current_user.id)

    if status_filter:
        query = query.filter(DonationRequest.status == status_filter)

    items = query.order_by(DonationRequest.created_at.desc()).all()
    return [serialize_request(i) for i in items]


@router.post("", response_model=DonationRequestOut, status_code=status.HTTP_201_CREATED)
def create_request(
    payload: DonationRequestCreate,
    current_user: User = Depends(require_roles("donor", "ngo")),
    db: Session = Depends(get_db),
):
    expire_stale_donations(db)
    donation = db.query(Donation).filter(Donation.id == payload.donation_id).first()
    if not donation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Donation not found.")
    if donation.status != "available" or not donation.is_safe_for_donation:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Donation is no longer available for requests (status: {donation.status}).",
        )

    match_obj: Optional[MatchResult] = None
    if current_user.role == "ngo":
        ngo_id = current_user.id
        donor_id = donation.donor_id
        initiated_by = "ngo"
        if payload.requirement_id:
            req_row = db.query(FoodRequirement).filter(FoodRequirement.id == payload.requirement_id).first()
            if not req_row or req_row.ngo_id != current_user.id:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid NGO requirement selected.")
            match_obj = (
                db.query(MatchResult)
                .filter(MatchResult.donation_id == donation.id, MatchResult.requirement_id == req_row.id)
                .first()
            )
    else:
        if donation.donor_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only offer your own donations.")
        if not payload.requirement_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Donors must specify a target NGO requirement when sending a surplus offer.",
            )
        req_row = db.query(FoodRequirement).filter(FoodRequirement.id == payload.requirement_id).first()
        if not req_row or req_row.status != "open":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Target NGO requirement is not open.")
        ngo_id = req_row.ngo_id
        donor_id = current_user.id
        initiated_by = "donor"
        match_obj = (
            db.query(MatchResult)
            .filter(MatchResult.donation_id == donation.id, MatchResult.requirement_id == req_row.id)
            .first()
        )

    dup = (
        db.query(DonationRequest)
        .filter(
            DonationRequest.donation_id == donation.id,
            DonationRequest.ngo_id == ngo_id,
            DonationRequest.status == "pending",
        )
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A pending request already exists for this donation and NGO.",
        )

    qty = payload.requested_quantity_kg or donation.remaining_quantity_kg
    if qty > donation.available_quantity_kg:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Requested quantity ({qty} kg) exceeds available quantity ({donation.available_quantity_kg} kg).",
        )

    req_obj = DonationRequest(
        donation_id=donation.id,
        requirement_id=payload.requirement_id,
        ngo_id=ngo_id,
        donor_id=donor_id,
        match_result_id=match_obj.id if match_obj else None,
        requested_quantity_kg=qty,
        proposed_pickup_time=ensure_utc(payload.proposed_pickup_time),
        message=payload.message.strip() if payload.message else None,
        initiated_by=initiated_by,
        status="pending",
    )
    db.add(req_obj)
    db.flush()

    if initiated_by == "ngo":
        ngo_name = current_user.ngo_profile.organization_name if current_user.ngo_profile else current_user.full_name
        create_notification(
            db,
            user_id=donor_id,
            title="New NGO Food Request",
            message=f"{ngo_name} requested {qty} kg of '{donation.food_name}'.",
            notification_type="request",
            related_entity_type="request",
            related_entity_id=req_obj.id,
            link_url="/donor/dashboard",
        )
    else:
        donor_name = current_user.donor_profile.organization_name if current_user.donor_profile else current_user.full_name
        create_notification(
            db,
            user_id=ngo_id,
            title="Surplus Food Offer Received",
            message=f"{donor_name} offered {qty} kg of '{donation.food_name}'. Accept to lock pickup.",
            notification_type="request",
            related_entity_type="request",
            related_entity_id=req_obj.id,
            link_url="/ngo/dashboard",
        )

    log_activity(
        db,
        action="request.created",
        entity_type="donation_request",
        entity_id=req_obj.id,
        user=current_user,
        details={"donation_id": donation.id, "initiated_by": initiated_by, "qty_kg": qty},
    )
    db.commit()
    realtime.emit(
        "request_created",
        target_user_ids=[donor_id, ngo_id],
        target_roles=["admin"],
        data={"request_id": req_obj.id, "donation_id": donation.id},
    )
    return serialize_request(_load_req(db, req_obj.id))


@router.put("/{request_id}/accept", response_model=DonationRequestOut)
def accept_request(
    request_id: int,
    payload: DonationRequestAction | None = None,
    current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    expire_stale_donations(db)
    req_obj = _load_req(db, request_id)
    if not req_obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found.")
    if req_obj.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Request is already '{req_obj.status}'.",
        )

    # Only the receiving party (or admin) can accept a pending request/offer
    if current_user.role == "donor":
        if req_obj.donor_id != current_user.id or req_obj.initiated_by != "ngo":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only accept incoming NGO requests for your donations.")
    elif current_user.role == "ngo":
        if req_obj.ngo_id != current_user.id or req_obj.initiated_by != "donor":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only accept incoming surplus offers sent by donors.")

    ngo_user = (
        db.query(User).options(joinedload(User.ngo_profile)).filter(User.id == req_obj.ngo_id).first()
    )
    if not ngo_user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target NGO account not found.")

    atomic_accept_donation(
        db,
        donation_id=req_obj.donation_id,
        ngo_user=ngo_user,
        actor=current_user,
        request_obj=req_obj,
        requirement_id=req_obj.requirement_id,
        notes=payload.notes if payload else None,
        delivery_mode=payload.delivery_mode if payload else "partner",
        delivery_partner_id=payload.delivery_partner_id if payload else None,
    )
    db.commit()
    realtime.emit(
        "request_updated",
        target_user_ids=[req_obj.donor_id, req_obj.ngo_id],
        target_roles=["delivery", "admin", "ngo"],
        include_public=True,
        data={"request_id": req_obj.id, "donation_id": req_obj.donation_id, "status": "accepted"},
    )
    return serialize_request(_load_req(db, req_obj.id))


@router.put("/{request_id}/reject", response_model=DonationRequestOut)
def reject_request(
    request_id: int,
    payload: DonationRequestAction | None = None,
    current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    req_obj = _load_req(db, request_id)
    if not req_obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found.")
    if req_obj.status != "pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Request is already '{req_obj.status}'.")

    if current_user.role == "donor" and req_obj.donor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == "ngo" and req_obj.ngo_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    req_obj.status = "rejected"
    req_obj.responded_at = utcnow()
    other_party_id = req_obj.ngo_id if current_user.id == req_obj.donor_id else req_obj.donor_id
    create_notification(
        db,
        user_id=other_party_id,
        title="Food Request Declined",
        message=f"Request for '{req_obj.donation.food_name}' was declined. {(payload.notes if payload and payload.notes else '')}".strip(),
        notification_type="request",
        related_entity_type="request",
        related_entity_id=req_obj.id,
    )
    log_activity(db, action="request.rejected", entity_type="donation_request", entity_id=req_obj.id, user=current_user)
    db.commit()
    realtime.emit(
        "request_updated",
        target_user_ids=[req_obj.donor_id, req_obj.ngo_id],
        target_roles=["admin"],
        data={"request_id": req_obj.id, "donation_id": req_obj.donation_id, "status": "rejected"},
    )
    return serialize_request(_load_req(db, req_obj.id))
