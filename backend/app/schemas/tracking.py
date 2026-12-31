from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field


TrackingStage = Literal[
    "Donation Created",
    "Donation Accepted",
    "Pickup Scheduled",
    "Food Collected",
    "Food Delivered",
    "Donation Completed",
]


class StatusHistoryOut(BaseModel):
    id: int
    status: str
    previous_status: Optional[str] = None
    changed_by_user_id: Optional[int] = None
    changed_by_name: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime


class TrackingRecordOut(BaseModel):
    id: int
    donation_id: int
    donation_code: str
    food_name: str
    food_category: str
    quantity_kg: float
    estimated_people_served: int
    donor_id: int
    donor_name: str
    donor_organization: str
    donor_phone: str
    donor_address: str
    donor_latitude: float
    donor_longitude: float
    ngo_id: Optional[int] = None
    ngo_name: Optional[str] = None
    ngo_organization: Optional[str] = None
    ngo_phone: Optional[str] = None
    ngo_address: Optional[str] = None
    ngo_latitude: Optional[float] = None
    ngo_longitude: Optional[float] = None
    delivery_partner_id: Optional[int] = None
    delivery_mode: Literal["partner", "self_pickup"] = "partner"
    current_status: str
    pickup_scheduled_at: Optional[datetime] = None
    collected_at: Optional[datetime] = None
    delivered_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    pickup_notes: Optional[str] = None
    delivery_notes: Optional[str] = None
    volunteer_name: Optional[str] = None
    volunteer_phone: Optional[str] = None
    driver_latitude: Optional[float] = None
    driver_longitude: Optional[float] = None
    driver_speed_kmh: Optional[float] = None
    driver_location_updated_at: Optional[datetime] = None
    history: list[StatusHistoryOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class TrackingStatusUpdate(BaseModel):
    status: TrackingStage
    notes: Optional[str] = Field(default=None, max_length=1000)
    volunteer_name: Optional[str] = Field(default=None, max_length=150)
    volunteer_phone: Optional[str] = Field(default=None, max_length=40)


class DriverLocationUpdate(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    speed_kmh: Optional[float] = Field(default=None, ge=0, le=300)


class AvailableDeliveryPartnerOut(BaseModel):
    id: int
    full_name: str
    phone: str
    vehicle_type: str
    vehicle_number: str
    city: str
    is_available: bool
    verified: bool
    distance_km: Optional[float] = None


class DeliveryMethodUpdate(BaseModel):
    delivery_mode: Literal["partner", "self_pickup"]
    delivery_partner_id: Optional[int] = None
    notes: Optional[str] = Field(default=None, max_length=500)
