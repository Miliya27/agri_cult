from datetime import date, datetime, timezone
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator


class AllocationSuggestRequest(BaseModel):
    booking_id: int = Field(gt=0)


class AllocationSuggestionOut(BaseModel):
    machine_id: int
    machine_name: str
    operator_id: int | None
    operator_name: str | None
    slot_start: datetime
    slot_end: datetime
    travel_buffer_minutes: int
    score: float
    reason: str


class AllocationAlternativeOut(BaseModel):
    machine_id: int
    machine_name: str
    operator_id: int | None
    operator_name: str | None
    slot_start: datetime
    slot_end: datetime
    travel_buffer_minutes: int
    score: float
    reason: str


class AllocationRejectionOut(BaseModel):
    machine_id: int
    machine_name: str
    reason: str


class AllocationSuggestResponse(BaseModel):
    booking_id: int
    allocation_status: str
    suggestion: AllocationSuggestionOut | None
    alternatives: list[AllocationAlternativeOut]
    rejected: list[AllocationRejectionOut]


class AllocationConfirmRequest(BaseModel):
    booking_id: int = Field(gt=0)
    machine_id: int = Field(gt=0)
    operator_id: int | None = Field(default=None, gt=0)
    slot_start: datetime
    slot_end: datetime

    @field_validator("slot_start", "slot_end")
    @classmethod
    def ensure_utc(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class AllocationConfirmResponse(BaseModel):
    id: int
    booking_id: int
    machine_id: int
    operator_id: int | None
    slot_start: datetime
    slot_end: datetime
    travel_buffer_minutes: int
    score: Decimal | None
    reason: str | None
    status: str
    job_id: int


class AllocationReleaseResponse(BaseModel):
    id: int
    booking_id: int
    status: str
    booking_status: str


class BatchSuggestRequest(BaseModel):
    date: date


class BatchSuggestResponse(BaseModel):
    date: date
    items: list[AllocationSuggestResponse]
    total: int


class ScheduleEntryOut(BaseModel):
    allocation_id: int
    booking_id: int
    machine_id: int
    machine_name: str
    operator_id: int | None
    operator_name: str | None
    farmer_name: str
    village_name: str
    slot_start: datetime
    slot_end: datetime
    travel_buffer_minutes: int
    status: str
    booking_status: str


class ScheduleResponse(BaseModel):
    items: list[ScheduleEntryOut]
    total: int


class AllocationExplainResponse(BaseModel):
    booking_id: int
    booking_status: str
    allocation_id: int | None
    stored_reason: str | None
    rejected: list[AllocationRejectionOut]
