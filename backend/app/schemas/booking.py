from datetime import datetime, timezone
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class BookingCreateRequest(BaseModel):
    field_id: int = Field(gt=0)
    machine_type_id: int = Field(gt=0)
    requested_start: datetime
    estimated_quantity: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    notes: str | None = None

    @field_validator("requested_start")
    @classmethod
    def ensure_utc(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class BookingCreateResponse(BaseModel):
    id: int
    status: str
    priority: int
    estimated_cost: Decimal
    machine_type: str


class BookingDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    farmer_id: int
    farmer_name: str
    field_id: int
    field_name: str
    village_id: int
    village_name: str
    machine_type_id: int
    machine_type: str
    machine_type_name: str
    requested_start: datetime
    estimated_duration_minutes: int | None
    estimated_quantity: Decimal
    estimated_cost: Decimal
    priority: int
    status: str
    notes: str | None
    created_at: datetime
    updated_at: datetime


class BookingRejectRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=500)

    @field_validator("reason")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Rejection reason must not be blank")
        return stripped
