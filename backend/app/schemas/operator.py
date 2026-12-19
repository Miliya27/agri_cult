from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class OperatorCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=5, max_length=15)
    password: str = Field(min_length=6, max_length=128)
    home_village_id: int = Field(gt=0)
    skills: list[str] = Field(default_factory=list)
    daily_wage: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    is_available: bool = True


class OperatorUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    home_village_id: int | None = Field(default=None, gt=0)
    skills: list[str] | None = None
    daily_wage: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    is_available: bool | None = None


class OperatorResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    name: str
    phone: str
    home_village_id: int
    skills: list[str]
    daily_wage: Decimal
    is_available: bool
