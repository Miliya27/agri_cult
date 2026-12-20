from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.db import get_db
from app.core.errors import APIError
from app.core.security import hash_password, require_role
from app.models.fleet import MachineType, Operator
from app.models.location import Village
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.operator import (
    OperatorCreateRequest,
    OperatorResponse,
    OperatorUpdateRequest,
)

router = APIRouter(prefix="/operators", tags=["operators"])


def _to_operator_response(operator: Operator) -> OperatorResponse:
    return OperatorResponse(
        id=operator.id,
        user_id=operator.user_id,
        name=operator.user.name,
        phone=operator.user.phone,
        home_village_id=operator.home_village_id,
        skills=list(operator.skills),
        daily_wage=operator.daily_wage,
        is_available=operator.is_available,
    )


def _validate_skills(db: Session, skills: list[str]) -> list[str]:
    unique_skills = list(dict.fromkeys(skills))
    if not unique_skills:
        return []
    known = set(
        db.scalars(select(MachineType.code).where(MachineType.code.in_(unique_skills))).all()
    )
    unknown = [code for code in unique_skills if code not in known]
    if unknown:
        raise APIError(
            400,
            f"Unknown machine type skill(s): {', '.join(unknown)}",
            "INVALID_SKILL",
        )
    return unique_skills


@router.get("", response_model=PaginatedResponse[OperatorResponse])
def list_operators(
    is_available: bool | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[OperatorResponse]:
    stmt = select(Operator).options(joinedload(Operator.user))
    count_stmt = select(func.count()).select_from(Operator)

    if is_available is not None:
        stmt = stmt.where(Operator.is_available.is_(is_available))
        count_stmt = count_stmt.where(Operator.is_available.is_(is_available))

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(stmt.order_by(Operator.id).limit(limit).offset(offset)).all()
    return PaginatedResponse(
        items=[_to_operator_response(row) for row in rows],
        total=total,
    )


@router.get("/{operator_id}", response_model=OperatorResponse)
def get_operator(
    operator_id: int,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> OperatorResponse:
    operator = db.scalar(
        select(Operator).options(joinedload(Operator.user)).where(Operator.id == operator_id)
    )
    if operator is None:
        raise APIError(404, "Operator not found", "OPERATOR_NOT_FOUND")
    return _to_operator_response(operator)


@router.post("", response_model=OperatorResponse, status_code=status.HTTP_201_CREATED)
def create_operator(
    payload: OperatorCreateRequest,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> OperatorResponse:
    if db.scalar(select(User).where(User.phone == payload.phone)) is not None:
        raise APIError(409, "Phone number already registered", "PHONE_EXISTS")

    if db.get(Village, payload.home_village_id) is None:
        raise APIError(404, "Village not found", "VILLAGE_NOT_FOUND")

    validated_skills = _validate_skills(db, payload.skills)

    user = User(
        name=payload.name,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        role="operator",
        is_active=True,
    )
    try:
        db.add(user)
        db.flush()
        operator = Operator(
            user_id=user.id,
            home_village_id=payload.home_village_id,
            skills=validated_skills,
            daily_wage=payload.daily_wage,
            is_available=payload.is_available,
        )
        db.add(operator)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise APIError(409, "Phone number already registered", "PHONE_EXISTS") from exc

    loaded = db.scalar(
        select(Operator).options(joinedload(Operator.user)).where(Operator.id == operator.id)
    )
    assert loaded is not None
    return _to_operator_response(loaded)


@router.patch("/{operator_id}", response_model=OperatorResponse)
def update_operator(
    operator_id: int,
    payload: OperatorUpdateRequest,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> OperatorResponse:
    operator = db.scalar(
        select(Operator).options(joinedload(Operator.user)).where(Operator.id == operator_id)
    )
    if operator is None:
        raise APIError(404, "Operator not found", "OPERATOR_NOT_FOUND")

    fields_set = payload.model_fields_set

    if "home_village_id" in fields_set and payload.home_village_id is not None:
        if db.get(Village, payload.home_village_id) is None:
            raise APIError(404, "Village not found", "VILLAGE_NOT_FOUND")
        operator.home_village_id = payload.home_village_id

    if "skills" in fields_set and payload.skills is not None:
        operator.skills = _validate_skills(db, payload.skills)

    if "name" in fields_set and payload.name is not None:
        operator.user.name = payload.name

    if "daily_wage" in fields_set and payload.daily_wage is not None:
        operator.daily_wage = payload.daily_wage

    if "is_available" in fields_set and payload.is_available is not None:
        operator.is_available = payload.is_available

    db.commit()
    db.refresh(operator)
    return _to_operator_response(operator)
