from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ToolRentalCreateRequest(BaseModel):
    farmer_id: int = Field(gt=0)
    machine_id: int = Field(gt=0)
    due_at: datetime
    deposit_paid: Decimal = Field(default=Decimal("1000.00"), ge=0, max_digits=12, decimal_places=2)

    @field_validator("due_at")
    @classmethod
    def ensure_utc(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class ToolRentalReturnRequest(BaseModel):
    condition_on_return: Literal["good", "damaged"]
    damage_charge: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    returned_at: datetime | None = None

    @field_validator("returned_at")
    @classmethod
    def ensure_utc(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class ToolRentalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    farmer_id: int
    farmer_name: str
    machine_id: int
    machine_name: str
    issued_at: datetime
    due_at: datetime
    returned_at: datetime | None
    deposit_paid: Decimal
    condition_on_return: str | None
    damage_charge: Decimal
    late_fee: Decimal
    refund_amount: Decimal | None
    extra_owed: Decimal = Decimal("0.00")
    invoice_id: int | None = None
