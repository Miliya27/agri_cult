from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import get_current_user
from app.models.fleet import MachineType
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.machine import MachineTypeResponse

router = APIRouter(tags=["machines"])


@router.get("/machine-types", response_model=PaginatedResponse[MachineTypeResponse])
def list_machine_types(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[MachineTypeResponse]:
    total = db.scalar(select(func.count()).select_from(MachineType)) or 0
    rows = db.scalars(
        select(MachineType).order_by(MachineType.id).limit(limit).offset(offset)
    ).all()
    return PaginatedResponse(
        items=[MachineTypeResponse.model_validate(row) for row in rows],
        total=total,
    )
