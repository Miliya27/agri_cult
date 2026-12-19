from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.dependencies import get_current_farmer, get_field_with_access
from app.core.errors import APIError
from app.core.security import require_role
from app.models.booking import Booking
from app.models.farmer import Farmer, Field
from app.models.location import Village
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.field import FieldCreateRequest, FieldResponse, FieldUpdateRequest

router = APIRouter(prefix="/fields", tags=["fields"])


@router.post("", response_model=FieldResponse, status_code=status.HTTP_201_CREATED)
def create_field(
    payload: FieldCreateRequest,
    farmer: Farmer = Depends(get_current_farmer),
    db: Session = Depends(get_db),
) -> FieldResponse:
    if db.get(Village, payload.village_id) is None:
        raise APIError(404, "Village not found", "VILLAGE_NOT_FOUND")

    field = Field(
        farmer_id=farmer.id,
        village_id=payload.village_id,
        name=payload.name,
        area_acres=payload.area_acres,
        crop_type=payload.crop_type,
        latitude=payload.latitude,
        longitude=payload.longitude,
    )
    db.add(field)
    db.commit()
    db.refresh(field)
    return FieldResponse.model_validate(field)


@router.get("", response_model=PaginatedResponse[FieldResponse])
def list_fields(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_role("farmer", "admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[FieldResponse]:
    stmt = select(Field)
    count_stmt = select(func.count()).select_from(Field)

    if current_user.role == "farmer":
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
        if farmer is None:
            return PaginatedResponse(items=[], total=0)
        stmt = stmt.where(Field.farmer_id == farmer.id)
        count_stmt = count_stmt.where(Field.farmer_id == farmer.id)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(stmt.order_by(Field.id).limit(limit).offset(offset)).all()
    return PaginatedResponse(
        items=[FieldResponse.model_validate(row) for row in rows],
        total=total,
    )


@router.get("/{field_id}", response_model=FieldResponse)
def get_field(field: Field = Depends(get_field_with_access)) -> FieldResponse:
    return FieldResponse.model_validate(field)


@router.patch("/{field_id}", response_model=FieldResponse)
def update_field(
    payload: FieldUpdateRequest,
    field: Field = Depends(get_field_with_access),
    db: Session = Depends(get_db),
) -> FieldResponse:
    fields_set = payload.model_fields_set

    if "village_id" in fields_set and payload.village_id is not None:
        if db.get(Village, payload.village_id) is None:
            raise APIError(404, "Village not found", "VILLAGE_NOT_FOUND")
        field.village_id = payload.village_id

    if "name" in fields_set and payload.name is not None:
        field.name = payload.name
    if "area_acres" in fields_set and payload.area_acres is not None:
        field.area_acres = payload.area_acres
    if "crop_type" in fields_set:
        field.crop_type = payload.crop_type
    if "latitude" in fields_set:
        field.latitude = payload.latitude
    if "longitude" in fields_set:
        field.longitude = payload.longitude

    db.commit()
    db.refresh(field)
    return FieldResponse.model_validate(field)


@router.delete("/{field_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_field(
    field: Field = Depends(get_field_with_access),
    db: Session = Depends(get_db),
) -> Response:
    has_booking = db.scalar(
        select(Booking.id).where(Booking.field_id == field.id).limit(1)
    )
    if has_booking is not None:
        raise APIError(409, "Field has existing bookings and cannot be deleted", "FIELD_IN_USE")

    db.delete(field)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
