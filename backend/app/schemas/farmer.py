from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class FarmerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    name: str
    phone: str
    village_id: int
    village_name: str
    group_rate_id: int | None
    group_rate_name: str | None = None
    address_note: str | None
    created_at: datetime


class FarmerUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    village_id: int | None = Field(default=None, gt=0)
    group_rate_id: int | None = Field(default=None, gt=0)
    address_note: str | None = None
