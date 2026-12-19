from decimal import Decimal

from pydantic import BaseModel, ConfigDict
from pydantic import Field as PydanticField


class FieldCreateRequest(BaseModel):
    name: str = PydanticField(min_length=1, max_length=120)
    village_id: int = PydanticField(gt=0)
    area_acres: Decimal = PydanticField(gt=0, max_digits=8, decimal_places=2)
    crop_type: str | None = PydanticField(default=None, max_length=60)
    latitude: Decimal | None = PydanticField(default=None, max_digits=9, decimal_places=6)
    longitude: Decimal | None = PydanticField(default=None, max_digits=9, decimal_places=6)


class FieldUpdateRequest(BaseModel):
    name: str | None = PydanticField(default=None, min_length=1, max_length=120)
    village_id: int | None = PydanticField(default=None, gt=0)
    area_acres: Decimal | None = PydanticField(default=None, gt=0, max_digits=8, decimal_places=2)
    crop_type: str | None = PydanticField(default=None, max_length=60)
    latitude: Decimal | None = PydanticField(default=None, max_digits=9, decimal_places=6)
    longitude: Decimal | None = PydanticField(default=None, max_digits=9, decimal_places=6)


class FieldResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    farmer_id: int
    name: str
    village_id: int
    area_acres: Decimal
    crop_type: str | None
    latitude: Decimal | None = None
    longitude: Decimal | None = None
