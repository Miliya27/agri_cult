from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.db import get_db
from app.core.dependencies import get_farmer_with_access
from app.core.errors import APIError
from app.core.security import get_current_user, require_role
from app.models.farmer import Farmer
from app.models.location import GroupRate, Village
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.farmer import FarmerResponse, FarmerUpdateRequest

router = APIRouter(prefix="/farmers", tags=["farmers"])


def _to_farmer_response(farmer: Farmer) -> FarmerResponse:
    return FarmerResponse(
        id=farmer.id,
        user_id=farmer.user_id,
        name=farmer.user.name,
        phone=farmer.user.phone,
        village_id=farmer.village_id,
        village_name=farmer.village.name,
        group_rate_id=farmer.group_rate_id,
        group_rate_name=farmer.group_rate.name if farmer.group_rate is not None else None,
        address_note=farmer.address_note,
        created_at=farmer.created_at,
    )


@router.get("", response_model=PaginatedResponse[FarmerResponse])
def list_farmers(
    village_id: int | None = Query(default=None, gt=0),
    search: str | None = Query(default=None, min_length=1),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[FarmerResponse]:
    stmt = (
        select(Farmer)
        .join(Farmer.user)
        .options(
            joinedload(Farmer.user),
            joinedload(Farmer.village),
            joinedload(Farmer.group_rate),
        )
    )
    count_stmt = select(func.count()).select_from(Farmer).join(Farmer.user)

    if village_id is not None:
        stmt = stmt.where(Farmer.village_id == village_id)
        count_stmt = count_stmt.where(Farmer.village_id == village_id)

    if search is not None:
        pattern = f"%{search.strip()}%"
        search_filter = or_(User.name.ilike(pattern), User.phone.ilike(pattern))
        stmt = stmt.where(search_filter)
        count_stmt = count_stmt.where(search_filter)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(stmt.order_by(Farmer.id).limit(limit).offset(offset)).all()
    return PaginatedResponse(
        items=[_to_farmer_response(row) for row in rows],
        total=total,
    )


@router.get("/{farmer_id}", response_model=FarmerResponse)
def get_farmer(farmer: Farmer = Depends(get_farmer_with_access)) -> FarmerResponse:
    return _to_farmer_response(farmer)


@router.patch("/{farmer_id}", response_model=FarmerResponse)
def update_farmer(
    payload: FarmerUpdateRequest,
    farmer: Farmer = Depends(get_farmer_with_access),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FarmerResponse:
    fields_set = payload.model_fields_set

    if "group_rate_id" in fields_set:
        if current_user.role != "admin":
            raise APIError(403, "Only admin can update group rate", "FORBIDDEN")
        if payload.group_rate_id is not None and db.get(GroupRate, payload.group_rate_id) is None:
            raise APIError(404, "Group rate not found", "GROUP_RATE_NOT_FOUND")
        farmer.group_rate_id = payload.group_rate_id

    if "village_id" in fields_set and payload.village_id is not None:
        if db.get(Village, payload.village_id) is None:
            raise APIError(404, "Village not found", "VILLAGE_NOT_FOUND")
        farmer.village_id = payload.village_id

    if "address_note" in fields_set:
        farmer.address_note = payload.address_note

    if "name" in fields_set and payload.name is not None:
        farmer.user.name = payload.name

    db.commit()
    db.refresh(farmer)
    return _to_farmer_response(farmer)
