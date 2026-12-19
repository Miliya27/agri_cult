from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.db import get_db
from app.core.errors import APIError
from app.core.security import get_current_user, require_role
from app.models.fleet import Machine, MachineType
from app.models.location import Village
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.machine import (
    MachineCreateRequest,
    MachineResponse,
    MachineStatus,
    MachineTypeResponse,
    MachineUpdateRequest,
)

router = APIRouter(tags=["machines"])


def _is_service_due(machine: Machine) -> bool:
    interval = machine.machine_type.service_interval_hours
    if interval is None:
        return False
    return (machine.engine_hours - machine.last_service_hours) >= interval


def _to_machine_response(machine: Machine) -> MachineResponse:
    return MachineResponse(
        id=machine.id,
        machine_type_id=machine.machine_type_id,
        name=machine.name,
        registration=machine.registration,
        status=machine.status,
        engine_hours=machine.engine_hours,
        last_service_hours=machine.last_service_hours,
        home_village_id=machine.home_village_id,
        service_due=_is_service_due(machine),
    )


def _get_machine_or_404(db: Session, machine_id: int) -> Machine:
    machine = db.scalar(
        select(Machine)
        .options(joinedload(Machine.machine_type))
        .where(Machine.id == machine_id)
    )
    if machine is None:
        raise APIError(404, "Machine not found", "MACHINE_NOT_FOUND")
    return machine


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


@router.get("/machines", response_model=PaginatedResponse[MachineResponse])
def list_machines(
    machine_type_id: int | None = Query(default=None, gt=0),
    machine_status: MachineStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[MachineResponse]:
    stmt = select(Machine).options(joinedload(Machine.machine_type))
    count_stmt = select(func.count()).select_from(Machine)

    if machine_type_id is not None:
        stmt = stmt.where(Machine.machine_type_id == machine_type_id)
        count_stmt = count_stmt.where(Machine.machine_type_id == machine_type_id)

    if machine_status is not None:
        stmt = stmt.where(Machine.status == machine_status)
        count_stmt = count_stmt.where(Machine.status == machine_status)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(stmt.order_by(Machine.id).limit(limit).offset(offset)).all()
    return PaginatedResponse(
        items=[_to_machine_response(row) for row in rows],
        total=total,
    )


@router.post("/machines", response_model=MachineResponse, status_code=status.HTTP_201_CREATED)
def create_machine(
    payload: MachineCreateRequest,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> MachineResponse:
    machine_type = db.get(MachineType, payload.machine_type_id)
    if machine_type is None:
        raise APIError(404, "Machine type not found", "MACHINE_TYPE_NOT_FOUND")
    if db.get(Village, payload.home_village_id) is None:
        raise APIError(404, "Village not found", "VILLAGE_NOT_FOUND")

    machine = Machine(
        machine_type_id=payload.machine_type_id,
        name=payload.name,
        registration=payload.registration,
        status=payload.status,
        engine_hours=payload.engine_hours,
        last_service_hours=payload.last_service_hours,
        home_village_id=payload.home_village_id,
    )
    db.add(machine)
    db.commit()
    return _to_machine_response(_get_machine_or_404(db, machine.id))


@router.get("/machines/service-due", response_model=PaginatedResponse[MachineResponse])
def list_service_due_machines(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[MachineResponse]:
    rows = db.scalars(
        select(Machine).options(joinedload(Machine.machine_type)).order_by(Machine.id)
    ).all()
    due_items = [_to_machine_response(row) for row in rows if _is_service_due(row)]
    return PaginatedResponse(items=due_items, total=len(due_items))


@router.get("/machines/{machine_id}", response_model=MachineResponse)
def get_machine(
    machine_id: int,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> MachineResponse:
    return _to_machine_response(_get_machine_or_404(db, machine_id))


@router.patch("/machines/{machine_id}", response_model=MachineResponse)
def update_machine(
    machine_id: int,
    payload: MachineUpdateRequest,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> MachineResponse:
    machine = _get_machine_or_404(db, machine_id)
    fields_set = payload.model_fields_set

    if "machine_type_id" in fields_set and payload.machine_type_id is not None:
        if db.get(MachineType, payload.machine_type_id) is None:
            raise APIError(404, "Machine type not found", "MACHINE_TYPE_NOT_FOUND")
        machine.machine_type_id = payload.machine_type_id

    if "home_village_id" in fields_set and payload.home_village_id is not None:
        if db.get(Village, payload.home_village_id) is None:
            raise APIError(404, "Village not found", "VILLAGE_NOT_FOUND")
        machine.home_village_id = payload.home_village_id

    if "name" in fields_set and payload.name is not None:
        machine.name = payload.name
    if "registration" in fields_set:
        machine.registration = payload.registration
    if "status" in fields_set and payload.status is not None:
        machine.status = payload.status
    if "engine_hours" in fields_set and payload.engine_hours is not None:
        machine.engine_hours = payload.engine_hours
    if "last_service_hours" in fields_set and payload.last_service_hours is not None:
        machine.last_service_hours = payload.last_service_hours

    db.commit()
    return _to_machine_response(_get_machine_or_404(db, machine.id))
