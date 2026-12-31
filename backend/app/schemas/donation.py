from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


FoodCategory = Literal[
    "Vegetarian",
    "Non-Vegetarian",
    "Snacks",
    "Dairy",
    "Bakery",
    "Fruits",
    "Vegetables",
    "Cooked Meals",
    "Packaged Food",
    "Others",
]

FoodCondition = Literal[
    "freshly_cooked",
    "refrigerated",
    "packaged_sealed",
    "room_temp_safe",
    "unsafe",
    "spoiled",
]

StorageCondition = Literal[
    "hot_held",
    "refrigerated",
    "ambient_clean",
    "improper",
]


class UploadedImageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    file_name: str
    file_url: str
    storage_provider: str
    content_type: str
    file_size_bytes: int
    is_primary: bool
    created_at: datetime


class DonorSummaryOut(BaseModel):
    id: int
    full_name: str
    organization_name: str
    organization_type: str
    phone: str
    city: str


class NGOSummaryOut(BaseModel):
    id: int
    full_name: str
    organization_name: str
    focus_area: str
    phone: str
    city: str


class DonationCreate(BaseModel):
    food_name: str = Field(..., min_length=2, max_length=200)
    food_category: FoodCategory
    food_description: str = Field(..., min_length=2, max_length=3000)
    available_quantity_kg: float = Field(..., gt=0, le=50000)
    preparation_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    preparation_time: str = Field(..., pattern=r"^\d{2}:\d{2}(:\d{2})?$")
    expiry_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    safe_consumption_deadline: datetime
    food_condition: FoodCondition
    storage_condition: StorageCondition
    estimated_people_served: int = Field(..., ge=1, le=500000)
    pickup_location: str = Field(..., min_length=2, max_length=200)
    complete_address: str = Field(..., min_length=3, max_length=500)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    contact_number: str = Field(..., min_length=7, max_length=40)
    additional_instructions: Optional[str] = Field(default=None, max_length=2000)


class DonationUpdate(BaseModel):
    food_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    food_category: Optional[FoodCategory] = None
    food_description: Optional[str] = Field(default=None, min_length=2, max_length=3000)
    available_quantity_kg: Optional[float] = Field(default=None, gt=0, le=50000)
    preparation_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    preparation_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}(:\d{2})?$")
    expiry_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    safe_consumption_deadline: Optional[datetime] = None
    food_condition: Optional[FoodCondition] = None
    storage_condition: Optional[StorageCondition] = None
    estimated_people_served: Optional[int] = Field(default=None, ge=1, le=500000)
    pickup_location: Optional[str] = Field(default=None, min_length=2, max_length=200)
    complete_address: Optional[str] = Field(default=None, min_length=3, max_length=500)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    contact_number: Optional[str] = Field(default=None, min_length=7, max_length=40)
    additional_instructions: Optional[str] = Field(default=None, max_length=2000)


class DonationCancelRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=500)


class DonationOut(BaseModel):
    id: int
    donation_code: str
    donor_id: int
    accepted_ngo_id: Optional[int] = None
    food_name: str
    food_category: str
    food_description: str
    available_quantity_kg: float
    remaining_quantity_kg: float
    preparation_date: str
    preparation_time: str
    expiry_date: str
    safe_consumption_deadline: datetime
    food_condition: str
    storage_condition: str
    estimated_people_served: int
    pickup_location: str
    complete_address: str
    latitude: float
    longitude: float
    contact_number: str
    additional_instructions: Optional[str] = None
    is_safe_for_donation: bool
    safety_notes: Optional[str] = None
    status: str
    images: list[UploadedImageOut] = Field(default_factory=list)
    donor_summary: Optional[DonorSummaryOut] = None
    distance_km: Optional[float] = None
    best_match_score: Optional[float] = None
    created_at: datetime
    updated_at: datetime


class RequirementCreate(BaseModel):
    required_food_name: str = Field(..., min_length=2, max_length=200)
    food_category: FoodCategory
    required_quantity_kg: float = Field(..., gt=0, le=50000)
    people_to_feed: int = Field(..., ge=1, le=500000)
    preferred_pickup_location: str = Field(..., min_length=2, max_length=200)
    complete_address: str = Field(..., min_length=3, max_length=500)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    max_distance_km: float = Field(default=25.0, gt=0, le=500)
    required_delivery_time: datetime
    additional_requirements: Optional[str] = Field(default=None, max_length=2000)


class RequirementUpdate(BaseModel):
    required_food_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    food_category: Optional[FoodCategory] = None
    required_quantity_kg: Optional[float] = Field(default=None, gt=0, le=50000)
    people_to_feed: Optional[int] = Field(default=None, ge=1, le=500000)
    preferred_pickup_location: Optional[str] = Field(default=None, min_length=2, max_length=200)
    complete_address: Optional[str] = Field(default=None, min_length=3, max_length=500)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    max_distance_km: Optional[float] = Field(default=None, gt=0, le=500)
    required_delivery_time: Optional[datetime] = None
    additional_requirements: Optional[str] = Field(default=None, max_length=2000)
    status: Optional[Literal["open", "fulfilled", "cancelled"]] = None


class RequirementOut(BaseModel):
    id: int
    requirement_code: str
    ngo_id: int
    required_food_name: str
    food_category: str
    required_quantity_kg: float
    people_to_feed: int
    preferred_pickup_location: str
    complete_address: str
    latitude: float
    longitude: float
    max_distance_km: float
    required_delivery_time: datetime
    additional_requirements: Optional[str] = None
    status: str
    ngo_summary: Optional[NGOSummaryOut] = None
    created_at: datetime
    updated_at: datetime
