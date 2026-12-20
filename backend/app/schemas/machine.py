from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

MachineStatus = Literal["available", "maintenance", "broken", "retired"]


class MachineTypeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    billing_unit: str
    rate: Decimal
    deposit: Decimal
    service_interval_hours: int | None
    needs_operator: bool
    is_assumed_rate: bool = False


class MachineCreateRequest(BaseModel):
    machine_type_id: int = Field(gt=0)
    name: str = Field(min_length=1, max_length=120)
    registration: str | None = Field(default=None, max_length=60)
    status: MachineStatus = "available"
    engine_hours: Decimal = Field(default=Decimal("0.0"), ge=0, max_digits=10, decimal_places=1)
    last_service_hours: Decimal = Field(
        default=Decimal("0.0"), ge=0, max_digits=10, decimal_places=1
    )
    home_village_id: int = Field(gt=0)


class MachineUpdateRequest(BaseModel):
    machine_type_id: int | None = Field(default=None, gt=0)
    name: str | None = Field(default=None, min_length=1, max_length=120)
    registration: str | None = Field(default=None, max_length=60)
    status: MachineStatus | None = None
    engine_hours: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=1)
    last_service_hours: Decimal | None = Field(
        default=None, ge=0, max_digits=10, decimal_places=1
    )
    home_village_id: int | None = Field(default=None, gt=0)


class MachineResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    machine_type_id: int
    name: str
    registration: str | None
    status: str
    engine_hours: Decimal
    last_service_hours: Decimal
    home_village_id: int
    service_due: bool
