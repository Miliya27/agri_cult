from decimal import Decimal

from pydantic import BaseModel, ConfigDict


class VillageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    latitude: Decimal
    longitude: Decimal
