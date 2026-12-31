from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_optional_user
from app.core.realtime import realtime
from app.database.session import get_db
from app.models.donation import Donation
from app.models.tracking import ReportedIssue
from app.models.user import User
from app.schemas.dashboard import ReportedIssueCreate, ReportedIssueOut
from app.services.workflow import create_notification, log_activity


router = APIRouter(prefix="/issues", tags=["Support & Reported Issues"])


@router.post("", response_model=ReportedIssueOut, status_code=status.HTTP_201_CREATED)
def submit_issue_or_inquiry(
    payload: ReportedIssueCreate,
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if current_user:
        reporter_name = payload.reporter_name or current_user.full_name
        reporter_email = str(payload.reporter_email) if payload.reporter_email else current_user.email
        reporter_user_id = current_user.id
    else:
        if not payload.reporter_name or not payload.reporter_email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Name and email are required for public inquiries.",
            )
        reporter_name = payload.reporter_name
        reporter_email = str(payload.reporter_email).lower()
        reporter_user_id = None

    if payload.donation_id is not None:
        exists = db.query(Donation.id).filter(Donation.id == payload.donation_id).first()
        if not exists:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Referenced donation not found.")

    issue = ReportedIssue(
        reporter_user_id=reporter_user_id,
        reporter_name=reporter_name.strip(),
        reporter_email=reporter_email.strip().lower(),
        issue_type=payload.issue_type,
        donation_id=payload.donation_id,
        subject=payload.subject.strip(),
        description=payload.description.strip(),
        priority=payload.priority,
        status="open",
    )
    db.add(issue)
    db.flush()

    # Notify platform admins
    admins = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).all()
    for admin in admins:
        create_notification(
            db,
            user_id=admin.id,
            title=f"New {payload.issue_type.replace('_', ' ').title()} Report",
            message=f"{reporter_name}: {payload.subject}",
            notification_type="warning",
            related_entity_type="issue",
            related_entity_id=issue.id,
            link_url="/admin/dashboard",
        )

    log_activity(
        db,
        action="issue.reported",
        entity_type="reported_issue",
        entity_id=issue.id,
        user=current_user,
        details={"issue_type": payload.issue_type, "priority": payload.priority},
    )
    db.commit()
    db.refresh(issue)
    realtime.emit("issue_reported", target_roles=["admin"], data={"issue_id": issue.id})
    return ReportedIssueOut.model_validate(issue)


@router.get("/mine", response_model=list[ReportedIssueOut])
def list_my_issues(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ReportedIssue)
        .filter(ReportedIssue.reporter_user_id == current_user.id)
        .order_by(ReportedIssue.created_at.desc())
        .all()
    )
    return [ReportedIssueOut.model_validate(r) for r in rows]
