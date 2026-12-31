from datetime import datetime
from typing import Any, Dict, Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.donation import DonationOut, RequirementOut


class MatchResultOut(BaseModel):
    id: int
    donation_id: int
    requirement_id: int
    ngo_id: int
    donor_id: int
    overall_score: float
    match_label: Literal["Excellent Match", "Good Match", "Moderate Match", "Low Match"]
    category_score: float
    quantity_score: float
    distance_score: float
    freshness_score: float
    pickup_feasibility_score: float
    distance_km: float
    remaining_safe_hours: float
    explanation: str
    score_breakdown: Dict[str, Any] = Field(default_factory=dict)
    is_eligible: bool
    is_dismissed: bool = False
    donation: Optional[DonationOut] = None
    requirement: Optional[RequirementOut] = None
    donor_organization: Optional[str] = None
    ngo_organization: Optional[str] = None
    existing_request_status: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class RecalculateResponse(BaseModel):
    recalculated_pairs: int
    eligible_matches: int
    message: str


class DonationRequestCreate(BaseModel):
    donation_id: int
    requirement_id: Optional[int] = None
    requested_quantity_kg: Optional[float] = Field(default=None, gt=0, le=50000)
    proposed_pickup_time: Optional[datetime] = None
    message: Optional[str] = Field(default=None, max_length=1000)


class DonationRequestAction(BaseModel):
    notes: Optional[str] = Field(default=None, max_length=1000)
    delivery_mode: Literal["partner", "self_pickup"] = "partner"
    delivery_partner_id: Optional[int] = None


class DonationRequestOut(BaseModel):
    id: int
    donation_id: int
    requirement_id: Optional[int] = None
    ngo_id: int
    donor_id: int
    match_result_id: Optional[int] = None
    requested_quantity_kg: float
    proposed_pickup_time: Optional[datetime] = None
    message: Optional[str] = None
    initiated_by: Literal["ngo", "donor"]
    status: Literal["pending", "accepted", "rejected", "cancelled"]
    responded_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    donation_code: Optional[str] = None
    food_name: Optional[str] = None
    food_category: Optional[str] = None
    donor_organization: Optional[str] = None
    ngo_organization: Optional[str] = None
    pickup_location: Optional[str] = None
    safe_consumption_deadline: Optional[datetime] = None
    match_score: Optional[float] = None
