from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import require_roles
from app.core.realtime import realtime
from app.core.security import utcnow
from app.database.session import get_db
from app.models.donation import Donation, FoodRequirement
from app.models.tracking import ActivityLog, DeliveryAssignment, ReportedIssue
from app.models.user import User
from app.schemas.auth import UserOut
from app.schemas.dashboard import (
    ActivityLogOut,
    AdminDashboardData,
    AdminUserUpdate,
    ReportedIssueOut,
    ReportedIssueUpdate,
)
from app.schemas.donation import DonationOut, RequirementOut
from app.schemas.tracking import TrackingRecordOut
from app.services.analytics import get_admin_dashboard
from app.services.matching import expire_stale_donations
from app.services.workflow import (
    create_notification,
    log_activity,
    serialize_donation,
    serialize_requirement,
    serialize_tracking,
)


router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/overview", response_model=AdminDashboardData)
def admin_overview(
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    data = get_admin_dashboard(db)
    db.commit()
    return data


@router.get("/users", response_model=list[UserOut])
def admin_list_users(
    role: Optional[str] = Query(default=None),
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
    return [UserOut.model_validate(u) for u in q.order_by(User.created_at.desc()).all()]


@router.put("/users/{user_id}", response_model=UserOut)
def admin_update_user(
    user_id: int,
    payload: AdminUserUpdate,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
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
    if user.id == admin.id and payload.is_active is False:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot deactivate your own admin account.")

    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.verified is not None:
        if user.donor_profile:
            user.donor_profile.verified = payload.verified
        if user.ngo_profile:
            user.ngo_profile.verified = payload.verified
        if user.delivery_profile:
            user.delivery_profile.verified = payload.verified

    log_activity(
        db,
        action="admin.user_updated",
        entity_type="user",
        entity_id=user.id,
        user=admin,
        details=payload.model_dump(exclude_unset=True),
    )
    db.commit()
    db.refresh(user)
    realtime.emit("user_updated", target_user_ids=[user.id], target_roles=["admin"], data={"user_id": user.id})
    return UserOut.model_validate(user)


@router.get("/donations", response_model=list[DonationOut])
def admin_list_donations(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    expire_stale_donations(db)
    db.commit()
    q = db.query(Donation).options(
        joinedload(Donation.donor).joinedload(User.donor_profile),
        joinedload(Donation.images),
    )
    if status_filter:
        q = q.filter(Donation.status == status_filter)
    return [serialize_donation(d) for d in q.order_by(Donation.created_at.desc()).all()]


@router.get("/requirements", response_model=list[RequirementOut])
def admin_list_requirements(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    q = db.query(FoodRequirement).options(joinedload(FoodRequirement.ngo).joinedload(User.ngo_profile))
    if status_filter:
        q = q.filter(FoodRequirement.status == status_filter)
    return [serialize_requirement(r) for r in q.order_by(FoodRequirement.created_at.desc()).all()]


@router.get("/deliveries", response_model=list[TrackingRecordOut])
def admin_list_deliveries(
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(DeliveryAssignment)
        .options(
            joinedload(DeliveryAssignment.donation),
            joinedload(DeliveryAssignment.donor).joinedload(User.donor_profile),
            joinedload(DeliveryAssignment.ngo).joinedload(User.ngo_profile),
            joinedload(DeliveryAssignment.delivery_partner).joinedload(User.delivery_profile),
            joinedload(DeliveryAssignment.history),
        )
        .order_by(DeliveryAssignment.updated_at.desc())
        .all()
    )
    return [serialize_tracking(r) for r in rows]


@router.get("/issues", response_model=list[ReportedIssueOut])
def admin_list_issues(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    q = db.query(ReportedIssue)
    if status_filter:
        q = q.filter(ReportedIssue.status == status_filter)
    return [ReportedIssueOut.model_validate(i) for i in q.order_by(ReportedIssue.created_at.desc()).all()]


@router.put("/issues/{issue_id}", response_model=ReportedIssueOut)
def admin_update_issue(
    issue_id: int,
    payload: ReportedIssueUpdate,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    issue = db.query(ReportedIssue).filter(ReportedIssue.id == issue_id).first()
    if not issue:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Issue report not found.")

    if payload.status is not None:
        issue.status = payload.status
        if payload.status in {"resolved", "dismissed"}:
            issue.resolved_by_user_id = admin.id
            issue.resolved_at = utcnow()
    if payload.priority is not None:
        issue.priority = payload.priority
    if payload.admin_notes is not None:
        issue.admin_notes = payload.admin_notes.strip() or None

    if issue.reporter_user_id and payload.status is not None:
        create_notification(
            db,
            user_id=issue.reporter_user_id,
            title=f"Issue Report Updated: {payload.status.replace('_', ' ').title()}",
            message=f"Your report '{issue.subject}' is now {payload.status}. {issue.admin_notes or ''}".strip(),
            notification_type="info",
            related_entity_type="issue",
            related_entity_id=issue.id,
        )

    log_activity(
        db,
        action="admin.issue_updated",
        entity_type="reported_issue",
        entity_id=issue.id,
        user=admin,
        details=payload.model_dump(exclude_unset=True),
    )
    db.commit()
    db.refresh(issue)
    realtime.emit(
        "issue_updated",
        target_user_ids=[issue.reporter_user_id] if issue.reporter_user_id else None,
        target_roles=["admin"],
        data={"issue_id": issue.id, "status": issue.status},
    )
    return ReportedIssueOut.model_validate(issue)


@router.get("/activity", response_model=list[ActivityLogOut])
def admin_list_activity(
    limit: int = Query(default=100, ge=1, le=500),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    logs = db.query(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(limit).all()
    return [ActivityLogOut.model_validate(entry) for entry in logs]
