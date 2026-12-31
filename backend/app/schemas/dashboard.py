from datetime import datetime
from typing import Any, Dict, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class CategoryStat(BaseModel):
    category: str
    count: int
    quantity_kg: float


class TrendPoint(BaseModel):
    label: str
    donations: int
    quantity_kg: float
    people_fed: int


class FeaturedMatchPublic(BaseModel):
    food_category: str
    distance_km: float
    quantity_kg: float
    overall_score: float
    match_label: str


class PublicImpactStats(BaseModel):
    total_food_saved_kg: float
    total_meals_served: int
    total_donations_count: int
    completed_donations_count: int
    active_donors_count: int
    active_ngos_count: int
    successful_matches_count: int
    featured_match: Optional[FeaturedMatchPublic] = None


class DonorDashboardData(BaseModel):
    total_food_donated_kg: float
    active_donations: int
    successful_matches: int
    pending_requests: int
    completed_donations: int
    total_people_fed: int
    food_saved_from_wastage_kg: float
    unread_notifications: int
    category_breakdown: list[CategoryStat]
    monthly_trends: list[TrendPoint]


class NGODashboardData(BaseModel):
    total_food_received_kg: float
    active_food_requests: int
    available_nearby_donations: int
    successful_matches: int
    pending_requests: int
    people_helped: int
    unread_notifications: int
    category_breakdown: list[CategoryStat]
    monthly_trends: list[TrendPoint]


class DeliveryDashboardData(BaseModel):
    total_deliveries_completed: int
    active_deliveries: int
    available_pickup_jobs: int
    total_kg_delivered: float
    people_served: int
    unread_notifications: int
    monthly_trends: list[TrendPoint]


class AdminDashboardData(BaseModel):
    total_users: int
    total_donors: int
    total_ngos: int
    total_delivery_partners: int
    total_donations: int
    active_donations: int
    completed_donations: int
    total_requirements: int
    open_requirements: int
    active_deliveries: int
    completed_deliveries: int
    total_food_saved_kg: float
    total_meals_served: int
    open_issues: int
    category_breakdown: list[CategoryStat]
    monthly_trends: list[TrendPoint]


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    title: str
    message: str
    notification_type: str
    related_entity_type: Optional[str] = None
    related_entity_id: Optional[int] = None
    link_url: Optional[str] = None
    is_read: bool
    read_at: Optional[datetime] = None
    created_at: datetime


class NotificationsResponse(BaseModel):
    items: list[NotificationOut]
    unread_count: int


IssueType = Literal[
    "contact_inquiry",
    "food_safety",
    "delivery_delay",
    "quality_issue",
    "account_issue",
    "platform_bug",
    "other",
]
IssuePriority = Literal["low", "medium", "high", "critical"]
IssueStatus = Literal["open", "in_progress", "resolved", "dismissed"]


class ReportedIssueCreate(BaseModel):
    reporter_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    reporter_email: Optional[EmailStr] = None
    issue_type: IssueType = "other"
    donation_id: Optional[int] = None
    subject: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=3, max_length=4000)
    priority: IssuePriority = "medium"


class ReportedIssueUpdate(BaseModel):
    status: Optional[IssueStatus] = None
    priority: Optional[IssuePriority] = None
    admin_notes: Optional[str] = Field(default=None, max_length=2000)


class ReportedIssueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    reporter_user_id: Optional[int] = None
    reporter_name: str
    reporter_email: str
    issue_type: str
    donation_id: Optional[int] = None
    subject: str
    description: str
    priority: str
    status: str
    admin_notes: Optional[str] = None
    resolved_by_user_id: Optional[int] = None
    resolved_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class AdminUserUpdate(BaseModel):
    is_active: Optional[bool] = None
    verified: Optional[bool] = None


class ActivityLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: Optional[int] = None
    actor_email: Optional[str] = None
    actor_role: Optional[str] = None
    action: str
    entity_type: str
    entity_id: Optional[int] = None
    details: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
