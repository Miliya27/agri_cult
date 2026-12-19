from decimal import Decimal

from pydantic import BaseModel, ConfigDict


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
