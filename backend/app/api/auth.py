from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.deps import bearer_scheme, get_current_user
from app.core.security import (
    create_access_token,
    decode_access_token,
    ensure_utc,
    generate_reset_token,
    hash_password,
    hash_reset_token,
    utcnow,
    verify_password,
)
from app.database.session import get_db
from app.models.user import (
    DeliveryProfile,
    DonorProfile,
    NGOProfile,
    PasswordResetToken,
    RevokedToken,
    User,
)
from app.schemas.auth import (
    AuthTokenResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserOut,
)
from app.services.workflow import log_activity


router = APIRouter(prefix="/auth", tags=["Authentication"])


def _load_user(db: Session, user_id: int) -> User:
    return (
        db.query(User)
        .options(
            joinedload(User.donor_profile),
            joinedload(User.ngo_profile),
            joinedload(User.delivery_profile),
        )
        .filter(User.id == user_id)
        .one()
    )


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User.id).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip(),
        is_active=True,
    )
    db.add(user)
    db.flush()

    if payload.role == "donor":
        org_name = (payload.organization_name or payload.full_name).strip()
        db.add(
            DonorProfile(
                user_id=user.id,
                organization_name=org_name,
                organization_type=(payload.organization_type or "Restaurant").strip(),
                address=payload.address.strip(),
                city=payload.city.strip(),
                latitude=payload.latitude,
                longitude=payload.longitude,
                contact_person=payload.full_name.strip(),
                contact_phone=payload.phone.strip(),
                fssai_license=payload.fssai_license.strip() if payload.fssai_license else None,
            )
        )
    elif payload.role == "ngo":
        org_name = (payload.organization_name or payload.full_name).strip()
        db.add(
            NGOProfile(
                user_id=user.id,
                organization_name=org_name,
                registration_number=payload.registration_number.strip() if payload.registration_number else None,
                focus_area=(payload.focus_area or "Community Food Relief").strip(),
                address=payload.address.strip(),
                city=payload.city.strip(),
                latitude=payload.latitude,
                longitude=payload.longitude,
                contact_person=payload.full_name.strip(),
                contact_phone=payload.phone.strip(),
                service_radius_km=payload.service_radius_km,
                beneficiary_capacity=payload.beneficiary_capacity,
            )
        )
    elif payload.role == "delivery":
        if not payload.vehicle_number or not payload.vehicle_number.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Vehicle number is required for delivery partner accounts.",
            )
        db.add(
            DeliveryProfile(
                user_id=user.id,
                vehicle_type=(payload.vehicle_type or "Bike").strip(),
                vehicle_number=payload.vehicle_number.strip().upper(),
                license_number=payload.license_number.strip() if payload.license_number else None,
                address=payload.address.strip(),
                city=payload.city.strip(),
                latitude=payload.latitude,
                longitude=payload.longitude,
                service_radius_km=payload.service_radius_km,
                is_available=True,
            )
        )

    log_activity(
        db,
        action="user.registered",
        entity_type="user",
        entity_id=user.id,
        user=user,
        details={"role": user.role, "city": payload.city},
    )
    db.commit()

    full_user = _load_user(db, user.id)
    token, _jti, _exp = create_access_token(full_user.id, full_user.role)
    return AuthTokenResponse(access_token=token, user=UserOut.model_validate(full_user))


@router.post("/login", response_model=AuthTokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .options(
            joinedload(User.donor_profile),
            joinedload(User.ngo_profile),
            joinedload(User.delivery_profile),
        )
        .filter(User.email == payload.email)
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated. Contact platform support.",
        )

    token, _jti, _exp = create_access_token(user.id, user.role)
    log_activity(db, action="user.login", entity_type="user", entity_id=user.id, user=user)
    db.commit()
    return AuthTokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/logout")
def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if credentials:
        try:
            payload = decode_access_token(credentials.credentials)
            jti = payload.get("jti")
            exp_ts = payload.get("exp")
            if jti and exp_ts:
                from datetime import datetime, timezone

                exists = db.query(RevokedToken.id).filter(RevokedToken.jti == jti).first()
                if not exists:
                    db.add(
                        RevokedToken(
                            jti=jti,
                            user_id=current_user.id,
                            expires_at=datetime.fromtimestamp(int(exp_ts), tz=timezone.utc),
                        )
                    )
                    log_activity(db, action="user.logout", entity_type="user", entity_id=current_user.id, user=current_user)
                    db.commit()
        except Exception:
            pass
    return {"message": "Signed out successfully."}


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@router.put("/profile", response_model=UserOut)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone.strip()

    if current_user.role == "donor" and current_user.donor_profile:
        prof = current_user.donor_profile
        if payload.organization_name is not None:
            prof.organization_name = payload.organization_name.strip()
        if payload.organization_type is not None:
            prof.organization_type = payload.organization_type.strip()
        if payload.fssai_license is not None:
            prof.fssai_license = payload.fssai_license.strip() or None
        if payload.address is not None:
            prof.address = payload.address.strip()
        if payload.city is not None:
            prof.city = payload.city.strip()
        if payload.latitude is not None:
            prof.latitude = payload.latitude
        if payload.longitude is not None:
            prof.longitude = payload.longitude
        if payload.bio is not None:
            prof.bio = payload.bio.strip() or None
        if payload.full_name is not None:
            prof.contact_person = current_user.full_name
        if payload.phone is not None:
            prof.contact_phone = current_user.phone

    elif current_user.role == "ngo" and current_user.ngo_profile:
        prof = current_user.ngo_profile
        if payload.organization_name is not None:
            prof.organization_name = payload.organization_name.strip()
        if payload.focus_area is not None:
            prof.focus_area = payload.focus_area.strip()
        if payload.registration_number is not None:
            prof.registration_number = payload.registration_number.strip() or None
        if payload.address is not None:
            prof.address = payload.address.strip()
        if payload.city is not None:
            prof.city = payload.city.strip()
        if payload.latitude is not None:
            prof.latitude = payload.latitude
        if payload.longitude is not None:
            prof.longitude = payload.longitude
        if payload.service_radius_km is not None:
            prof.service_radius_km = payload.service_radius_km
        if payload.beneficiary_capacity is not None:
            prof.beneficiary_capacity = payload.beneficiary_capacity
        if payload.bio is not None:
            prof.bio = payload.bio.strip() or None
        if payload.full_name is not None:
            prof.contact_person = current_user.full_name
        if payload.phone is not None:
            prof.contact_phone = current_user.phone

    elif current_user.role == "delivery" and current_user.delivery_profile:
        prof = current_user.delivery_profile
        if payload.vehicle_type is not None:
            prof.vehicle_type = payload.vehicle_type.strip()
        if payload.vehicle_number is not None:
            prof.vehicle_number = payload.vehicle_number.strip().upper()
        if payload.license_number is not None:
            prof.license_number = payload.license_number.strip() or None
        if payload.is_available is not None:
            prof.is_available = payload.is_available
        if payload.address is not None:
            prof.address = payload.address.strip()
        if payload.city is not None:
            prof.city = payload.city.strip()
        if payload.latitude is not None:
            prof.latitude = payload.latitude
        if payload.longitude is not None:
            prof.longitude = payload.longitude
        if payload.service_radius_km is not None:
            prof.service_radius_km = payload.service_radius_km
        if payload.bio is not None:
            prof.bio = payload.bio.strip() or None

    log_activity(db, action="user.profile_updated", entity_type="user", entity_id=current_user.id, user=current_user)
    db.commit()
    return UserOut.model_validate(_load_user(db, current_user.id))


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    generic_msg = "If an account exists for that email, password reset instructions have been generated."
    if not user:
        return ForgotPasswordResponse(message=generic_msg, reset_token=None)

    raw_token, digest = generate_reset_token()
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=digest,
            expires_at=utcnow() + timedelta(minutes=30),
        )
    )
    db.commit()

    exposed = raw_token if (settings.EXPOSE_RESET_TOKEN_IN_RESPONSE and not settings.is_production) else None
    return ForgotPasswordResponse(message=generic_msg, reset_token=exposed)


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    digest = hash_reset_token(payload.token.strip())
    record = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == digest).first()
    if not record or record.used_at is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or already used reset token.")
    exp = ensure_utc(record.expires_at)
    if not exp or exp < utcnow():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset token has expired.")

    user = db.query(User).filter(User.id == record.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    user.password_hash = hash_password(payload.new_password)
    record.used_at = utcnow()
    log_activity(db, action="user.password_reset", entity_type="user", entity_id=user.id, user=user)
    db.commit()
    return {"message": "Password updated successfully. You can now sign in with your new password."}
