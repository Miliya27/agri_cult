from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class JobPhotoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    url: str
    kind: str
    uploaded_at: datetime


class FuelLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    machine_id: int
    job_id: int | None
    litres: Decimal
    cost: Decimal | None
    logged_at: datetime


class JobStartRequest(BaseModel):
    start_meter: Decimal = Field(ge=0, max_digits=10, decimal_places=1)


class FuelCreateRequest(BaseModel):
    litres: Decimal = Field(gt=0, max_digits=6, decimal_places=2)
    cost: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)


class JobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    booking_id: int
    allocation_id: int
    allocation_status: str
    machine_id: int
    machine_name: str
    operator_id: int | None = None
    operator_name: str | None = None
    farmer_id: int
    farmer_name: str
    field_id: int
    field_name: str
    village_id: int
    village_name: str
    scheduled_start: datetime | None = None
    status: str
    started_at: datetime | None
    completed_at: datetime | None
    start_meter: Decimal | None
    end_meter: Decimal | None
    area_acres: Decimal | None
    hours_worked: Decimal | None
    farmer_confirmed_at: datetime | None
    notes: str | None
    photos: list[JobPhotoOut] = Field(default_factory=list)
    fuel_logs: list[FuelLogOut] = Field(default_factory=list)
