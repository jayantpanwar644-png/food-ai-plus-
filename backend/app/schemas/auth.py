from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.security import validate_password_strength


PublicRole = Literal["donor", "ngo", "delivery"]
UserRole = Literal["donor", "ngo", "delivery", "admin"]


class DonorProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    organization_name: str
    organization_type: str
    address: str
    city: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    contact_person: str
    contact_phone: str
    fssai_license: Optional[str] = None
    bio: Optional[str] = None
    verified: bool


class NGOProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    organization_name: str
    registration_number: Optional[str] = None
    focus_area: str
    address: str
    city: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    contact_person: str
    contact_phone: str
    service_radius_km: float
    beneficiary_capacity: int
    bio: Optional[str] = None
    verified: bool


class DeliveryProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vehicle_type: str
    vehicle_number: str
    license_number: Optional[str] = None
    address: str
    city: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    service_radius_km: float
    is_available: bool
    bio: Optional[str] = None
    verified: bool


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    role: UserRole
    full_name: str
    phone: str
    is_active: bool
    created_at: datetime
    donor_profile: Optional[DonorProfileOut] = None
    ngo_profile: Optional[NGOProfileOut] = None
    delivery_profile: Optional[DeliveryProfileOut] = None


class RegisterRequest(BaseModel):
    # Public self-registration strictly forbids 'admin' role.
    role: PublicRole
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str = Field(..., min_length=7, max_length=40)
    password: str = Field(..., min_length=8, max_length=128)

    organization_name: Optional[str] = Field(default=None, max_length=200)
    organization_type: Optional[str] = Field(default="Restaurant", max_length=100)
    registration_number: Optional[str] = Field(default=None, max_length=120)
    fssai_license: Optional[str] = Field(default=None, max_length=100)
    focus_area: Optional[str] = Field(default="Underprivileged Children & Families", max_length=200)

    vehicle_type: Optional[str] = Field(default="Bike", max_length=80)
    vehicle_number: Optional[str] = Field(default=None, max_length=60)
    license_number: Optional[str] = Field(default=None, max_length=100)

    address: str = Field(..., min_length=3, max_length=500)
    city: str = Field(..., min_length=2, max_length=120)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    service_radius_km: float = Field(default=25.0, gt=0, le=500)
    beneficiary_capacity: int = Field(default=100, ge=1, le=100000)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()

    @field_validator("password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        validate_password_strength(v)
        return v


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=40)
    organization_name: Optional[str] = Field(default=None, max_length=200)
    organization_type: Optional[str] = Field(default=None, max_length=100)
    focus_area: Optional[str] = Field(default=None, max_length=200)
    registration_number: Optional[str] = Field(default=None, max_length=120)
    fssai_license: Optional[str] = Field(default=None, max_length=100)
    vehicle_type: Optional[str] = Field(default=None, max_length=80)
    vehicle_number: Optional[str] = Field(default=None, max_length=60)
    license_number: Optional[str] = Field(default=None, max_length=100)
    is_available: Optional[bool] = None
    address: Optional[str] = Field(default=None, max_length=500)
    city: Optional[str] = Field(default=None, max_length=120)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    service_radius_km: Optional[float] = Field(default=None, gt=0, le=500)
    beneficiary_capacity: Optional[int] = Field(default=None, ge=1, le=100000)
    bio: Optional[str] = Field(default=None, max_length=2000)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class ForgotPasswordResponse(BaseModel):
    message: str
    reset_token: Optional[str] = None


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=256)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        validate_password_strength(v)
        return v
