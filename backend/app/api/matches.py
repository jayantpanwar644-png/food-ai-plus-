from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import require_roles
from app.core.realtime import realtime
from app.database.session import get_db
from app.models.donation import Donation, FoodRequirement, MatchResult
from app.models.user import User
from app.schemas.matching import MatchResultOut, RecalculateResponse
from app.services.matching import expire_stale_donations, recalculate_all_matches
from app.services.workflow import serialize_match


router = APIRouter(prefix="/matches", tags=["AI Smart Matching"])


def _match_query(db: Session):
    return db.query(MatchResult).options(
        joinedload(MatchResult.donation).joinedload(Donation.donor).joinedload(User.donor_profile),
        joinedload(MatchResult.donation).joinedload(Donation.images),
        joinedload(MatchResult.requirement).joinedload(FoodRequirement.ngo).joinedload(User.ngo_profile),
        joinedload(MatchResult.donor).joinedload(User.donor_profile),
        joinedload(MatchResult.ngo).joinedload(User.ngo_profile),
    )


@router.get("", response_model=list[MatchResultOut])
def list_matches(
    category: Optional[str] = Query(default=None),
    min_score: float = Query(default=0.0, ge=0.0, le=100.0),
    requirement_id: Optional[int] = Query(default=None),
    donation_id: Optional[int] = Query(default=None),
    include_ineligible: bool = Query(default=False),
    current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    expire_stale_donations(db)
    db.commit()

    query = _match_query(db)
    if current_user.role == "donor":
        query = query.filter(MatchResult.donor_id == current_user.id)
    elif current_user.role == "ngo":
        query = query.filter(MatchResult.ngo_id == current_user.id, MatchResult.is_dismissed.is_(False))

    joined_donation = False
    if not include_ineligible:
        query = query.join(Donation, MatchResult.donation_id == Donation.id).filter(
            MatchResult.is_eligible.is_(True),
            Donation.status == "available",
            Donation.is_safe_for_donation.is_(True),
            Donation.accepted_ngo_id.is_(None),
        )
        joined_donation = True
    if min_score > 0:
        query = query.filter(MatchResult.overall_score >= min_score)
    if requirement_id is not None:
        query = query.filter(MatchResult.requirement_id == requirement_id)
    if donation_id is not None:
        query = query.filter(MatchResult.donation_id == donation_id)
    if category:
        if not joined_donation:
            query = query.join(Donation, MatchResult.donation_id == Donation.id)
        query = query.filter(Donation.food_category == category)

    matches = query.order_by(MatchResult.overall_score.desc(), MatchResult.distance_km.asc()).all()
    return [serialize_match(db, m) for m in matches]


@router.get("/{match_id}", response_model=MatchResultOut)
def get_match(
    match_id: int,
    current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    match = _match_query(db).filter(MatchResult.id == match_id).first()
    if not match:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match record not found.")
    if current_user.role == "donor" and match.donor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == "ngo" and match.ngo_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    return serialize_match(db, match)


@router.put("/{match_id}/reject", response_model=MatchResultOut)
def reject_match(
    match_id: int,
    current_user: User = Depends(require_roles("ngo", "donor", "admin")),
    db: Session = Depends(get_db),
):
    match = _match_query(db).filter(MatchResult.id == match_id).first()
    if not match:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match record not found.")
    if current_user.role == "ngo" and match.ngo_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == "donor" and match.donor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    match.is_dismissed = True
    db.commit()
    return serialize_match(db, _match_query(db).filter(MatchResult.id == match_id).one())


@router.post("/recalculate", response_model=RecalculateResponse)
def recalculate_matches(
    _current_user: User = Depends(require_roles("donor", "ngo", "admin")),
    db: Session = Depends(get_db),
):
    pairs, eligible = recalculate_all_matches(db)
    db.commit()
    realtime.emit(
        "matches_updated",
        target_roles=["donor", "ngo", "admin"],
        include_public=True,
        data={"recalculated_pairs": pairs, "eligible_matches": eligible},
    )
    return RecalculateResponse(
        recalculated_pairs=pairs,
        eligible_matches=eligible,
        message=f"Recalculated {pairs} donation-requirement pairs. Found {eligible} eligible match(es).",
    )
