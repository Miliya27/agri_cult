from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.db import get_db
from app.core.errors import APIError
from app.core.security import get_current_user, require_role
from app.models.farmer import Farmer, Field
from app.models.user import User


def get_current_farmer(
    current_user: User = Depends(require_role("farmer")),
    db: Session = Depends(get_db),
) -> Farmer:
    farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
    if farmer is None:
        raise APIError(404, "Farmer profile not found", "FARMER_NOT_FOUND")
    return farmer


def get_farmer_with_access(
    farmer_id: int,
    current_user: User = Depends(require_role("farmer", "admin")),
    db: Session = Depends(get_db),
) -> Farmer:
    farmer = db.scalar(
        select(Farmer)
        .options(
            joinedload(Farmer.user),
            joinedload(Farmer.village),
            joinedload(Farmer.group_rate),
        )
        .where(Farmer.id == farmer_id)
    )
    if farmer is None:
        raise APIError(404, "Farmer not found", "FARMER_NOT_FOUND")
    if current_user.role != "admin" and farmer.user_id != current_user.id:
        raise APIError(403, "Not authorized to access this farmer", "FORBIDDEN")
    return farmer


def get_field_with_access(
    field_id: int,
    current_user: User = Depends(require_role("farmer", "admin")),
    db: Session = Depends(get_db),
) -> Field:
    field = db.get(Field, field_id)
    if field is None:
        raise APIError(404, "Field not found", "FIELD_NOT_FOUND")
    if current_user.role == "admin":
        return field
    farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
    if farmer is None or field.farmer_id != farmer.id:
        raise APIError(403, "You do not own this field", "NOT_YOUR_FIELD")
    return field
