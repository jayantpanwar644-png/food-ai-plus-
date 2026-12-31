import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.core.realtime import realtime
from app.core.security import ensure_utc, utcnow
from app.database.session import get_db
from app.models.donation import FoodRequirement, MatchResult
from app.models.user import User
from app.schemas.donation import RequirementCreate, RequirementOut, RequirementUpdate
from app.services.matching import recalculate_matches_for_requirement
from app.services.workflow import create_notification, log_activity, serialize_requirement


router = APIRouter(prefix="/requirements", tags=["NGO Requirements"])


def _load_req(db: Session, req_id: int) -> Optional[FoodRequirement]:
    return (
        db.query(FoodRequirement)
        .options(joinedload(FoodRequirement.ngo).joinedload(User.ngo_profile))
        .filter(FoodRequirement.id == req_id)
        .first()
    )


@router.get("", response_model=list[RequirementOut])
def list_requirements(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    category: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(FoodRequirement).options(joinedload(FoodRequirement.ngo).joinedload(User.ngo_profile))
    if current_user.role == "ngo":
        query = query.filter(FoodRequirement.ngo_id == current_user.id)
    elif current_user.role == "donor":
        query = query.filter(FoodRequirement.status == "open")
    elif current_user.role == "delivery":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Delivery partners cannot browse NGO requirements.")

    if status_filter:
        query = query.filter(FoodRequirement.status == status_filter)
    if category:
        query = query.filter(FoodRequirement.food_category == category)

    reqs = query.order_by(FoodRequirement.created_at.desc()).all()
    return [serialize_requirement(r) for r in reqs]


@router.post("", response_model=RequirementOut, status_code=status.HTTP_201_CREATED)
def create_requirement(
    payload: RequirementCreate,
    current_user: User = Depends(require_roles("ngo")),
    db: Session = Depends(get_db),
):
    delivery_time = ensure_utc(payload.required_delivery_time)
    if delivery_time is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid required delivery time.")

    req = FoodRequirement(
        requirement_code=f"REQ-{utcnow().strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}",
        ngo_id=current_user.id,
        required_food_name=payload.required_food_name.strip(),
        food_category=payload.food_category,
        required_quantity_kg=payload.required_quantity_kg,
        people_to_feed=payload.people_to_feed,
        preferred_pickup_location=payload.preferred_pickup_location.strip(),
        complete_address=payload.complete_address.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        max_distance_km=payload.max_distance_km,
        required_delivery_time=delivery_time,
        additional_requirements=payload.additional_requirements.strip() if payload.additional_requirements else None,
        status="open",
    )
    db.add(req)
    db.flush()

    _total, eligible = recalculate_matches_for_requirement(db, req)
    if eligible > 0:
        create_notification(
            db,
            user_id=current_user.id,
            title="Compatible Donations Found",
            message=f"Your requirement '{req.required_food_name}' matched with {eligible} safe surplus donation(s).",
            notification_type="match",
            related_entity_type="requirement",
            related_entity_id=req.id,
            link_url=f"/matches?requirement_id={req.id}",
        )

    log_activity(
        db,
        action="requirement.created",
        entity_type="requirement",
        entity_id=req.id,
        user=current_user,
        details={"requirement_code": req.requirement_code, "eligible_matches": eligible},
    )
    db.commit()
    realtime.emit(
        "requirement_created",
        target_user_ids=[current_user.id],
        target_roles=["donor", "admin"],
        include_public=True,
        data={"requirement_id": req.id, "eligible_matches": eligible},
    )
    return serialize_requirement(_load_req(db, req.id))


@router.put("/{req_id}", response_model=RequirementOut)
def update_requirement(
    req_id: int,
    payload: RequirementUpdate,
    current_user: User = Depends(require_roles("ngo", "admin")),
    db: Session = Depends(get_db),
):
    req = _load_req(db, req_id)
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requirement not found.")
    if current_user.role != "admin" and req.ngo_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only update your own requirements.")

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        if isinstance(value, str):
            value = value.strip()
        if field == "required_delivery_time" and value is not None:
            value = ensure_utc(value)
        setattr(req, field, value)

    if req.status == "open":
        recalculate_matches_for_requirement(db, req)
    else:
        db.query(MatchResult).filter(MatchResult.requirement_id == req.id).update(
            {"is_eligible": False}, synchronize_session=False
        )

    log_activity(db, action="requirement.updated", entity_type="requirement", entity_id=req.id, user=current_user)
    db.commit()
    realtime.emit(
        "requirement_updated",
        target_user_ids=[req.ngo_id],
        target_roles=["donor", "admin"],
        include_public=True,
        data={"requirement_id": req.id},
    )
    return serialize_requirement(_load_req(db, req.id))


@router.delete("/{req_id}")
def delete_requirement(
    req_id: int,
    current_user: User = Depends(require_roles("ngo", "admin")),
    db: Session = Depends(get_db),
):
    req = _load_req(db, req_id)
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requirement not found.")
    if current_user.role != "admin" and req.ngo_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only delete your own requirements.")

    code = req.requirement_code
    db.delete(req)
    log_activity(db, action="requirement.deleted", entity_type="requirement", entity_id=req_id, user=current_user)
    db.commit()
    realtime.emit(
        "requirement_deleted",
        target_roles=["donor", "admin"],
        include_public=True,
        data={"requirement_id": req_id},
    )
    return {"message": f"Requirement {code} deleted."}
