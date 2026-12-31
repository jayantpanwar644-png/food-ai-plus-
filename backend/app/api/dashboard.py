from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.database.session import get_db
from app.models.user import User
from app.schemas.dashboard import (
    DeliveryDashboardData,
    DonorDashboardData,
    NGODashboardData,
    PublicImpactStats,
)
from app.services.analytics import (
    get_delivery_dashboard,
    get_donor_dashboard,
    get_ngo_dashboard,
    get_public_impact_stats,
)


router = APIRouter(prefix="/dashboard", tags=["Dashboard Analytics"])


@router.get("/public", response_model=PublicImpactStats)
def public_stats(db: Session = Depends(get_db)):
    data = get_public_impact_stats(db)
    db.commit()
    return data


@router.get("/donor", response_model=DonorDashboardData)
def donor_dashboard(
    current_user: User = Depends(require_roles("donor")),
    db: Session = Depends(get_db),
):
    data = get_donor_dashboard(db, current_user)
    db.commit()
    return data


@router.get("/ngo", response_model=NGODashboardData)
def ngo_dashboard(
    current_user: User = Depends(require_roles("ngo")),
    db: Session = Depends(get_db),
):
    data = get_ngo_dashboard(db, current_user)
    db.commit()
    return data


@router.get("/delivery", response_model=DeliveryDashboardData)
def delivery_dashboard(
    current_user: User = Depends(require_roles("delivery")),
    db: Session = Depends(get_db),
):
    return get_delivery_dashboard(db, current_user)
