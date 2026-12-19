from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import get_current_user
from app.models.location import Village
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.village import VillageResponse

router = APIRouter(prefix="/villages", tags=["villages"])


@router.get("", response_model=PaginatedResponse[VillageResponse])
def list_villages(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[VillageResponse]:
    total = db.scalar(select(func.count()).select_from(Village)) or 0
    rows = db.scalars(
        select(Village).order_by(Village.name).limit(limit).offset(offset)
    ).all()
    return PaginatedResponse(
        items=[VillageResponse.model_validate(row) for row in rows],
        total=total,
    )
