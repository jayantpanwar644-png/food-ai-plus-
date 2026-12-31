from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.database.session import get_db
from app.models.user import User
from app.schemas.auth import ProfileUpdateRequest, UserOut
from app.api.auth import update_profile as _update_profile


router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserOut)
def get_my_profile(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@router.put("/me", response_model=UserOut)
def update_my_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _update_profile(payload=payload, current_user=current_user, db=db)


@router.get("", response_model=list[UserOut])
def list_users(
    role: str | None = Query(default=None),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    q = db.query(User).options(
        joinedload(User.donor_profile),
        joinedload(User.ngo_profile),
        joinedload(User.delivery_profile),
    )
    if role:
        q = q.filter(User.role == role)
    users = q.order_by(User.created_at.desc()).all()
    return [UserOut.model_validate(u) for u in users]


@router.get("/{user_id}", response_model=UserOut)
def get_user_by_id(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "admin" and current_user.id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You may only access your own user profile.",
        )
    user = (
        db.query(User)
        .options(
            joinedload(User.donor_profile),
            joinedload(User.ngo_profile),
            joinedload(User.delivery_profile),
        )
        .filter(User.id == user_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return UserOut.model_validate(user)
