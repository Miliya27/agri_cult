from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class BreakdownCreateRequest(BaseModel):
    machine_id: int = Field(gt=0)
    description: str = Field(min_length=1, max_length=1000)


class MaintenanceCreateRequest(BaseModel):
    machine_id: int = Field(gt=0)
    kind: Literal["service", "breakdown"] = "service"
    description: str = Field(min_length=1, max_length=1000)


class MaintenanceCompleteRequest(BaseModel):
    parts_used: str | None = None
    cost: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    engine_hours_at: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=1)


class MaintenanceRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    machine_id: int
    machine_name: str
    kind: str
    status: str
    description: str
    reported_by: int
    started_at: datetime
    ended_at: datetime | None
    engine_hours_at: Decimal | None
    parts_used: str | None
    cost: Decimal | None


class AffectedBookingOut(BaseModel):
    booking_id: int
    allocation_id: int
    farmer_id: int
    status: str


class BreakdownResponse(BaseModel):
    record: MaintenanceRecordOut
    machine_status: str
    affected_bookings: list[AffectedBookingOut]
