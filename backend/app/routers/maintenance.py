from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.db import get_db
from app.core.errors import APIError
from app.core.security import require_role
from app.models.booking import Allocation
from app.models.fleet import Operator
from app.models.job import Job
from app.models.maintenance import MaintenanceRecord
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.maintenance import (
    AffectedBookingOut,
    BreakdownCreateRequest,
    BreakdownResponse,
    MaintenanceCompleteRequest,
    MaintenanceCreateRequest,
    MaintenanceRecordOut,
)
from app.services.maintenance_service import (
    complete_maintenance,
    report_breakdown,
    schedule_maintenance,
)

router = APIRouter(prefix="/maintenance", tags=["maintenance"])


def _to_maintenance_out(record: MaintenanceRecord) -> MaintenanceRecordOut:
    return MaintenanceRecordOut(
        id=record.id,
        machine_id=record.machine_id,
        machine_name=record.machine.name,
        kind=record.kind,
        status=record.status,
        description=record.description,
        reported_by=record.reported_by,
        started_at=record.started_at,
        ended_at=record.ended_at,
        engine_hours_at=record.engine_hours_at,
        parts_used=record.parts_used,
        cost=record.cost,
    )


@router.post("/breakdown", response_model=BreakdownResponse, status_code=status.HTTP_201_CREATED)
def report_breakdown_endpoint(
    payload: BreakdownCreateRequest,
    actor: User = Depends(require_role("operator", "admin")),
    db: Session = Depends(get_db),
) -> BreakdownResponse:
    if actor.role == "operator":
        operator = db.scalar(select(Operator).where(Operator.user_id == actor.id))
        has_active_job = (
            db.scalar(
                select(Allocation.id)
                .outerjoin(Job, Job.allocation_id == Allocation.id)
                .where(
                    Allocation.operator_id == operator.id,
                    Allocation.machine_id == payload.machine_id,
                    Allocation.status == "active",
                    or_(Job.id.is_(None), Job.status.in_(("assigned", "in_progress"))),
                )
                .limit(1)
            )
            if operator is not None
            else None
        )
        if has_active_job is None:
            raise APIError(
                403,
                "Operators can only report breakdowns for machines on their active jobs",
                "FORBIDDEN",
            )

    record, machine, affected = report_breakdown(
        db,
        machine_id=payload.machine_id,
        description=payload.description,
        actor=actor,
    )
    loaded = db.scalar(
        select(MaintenanceRecord)
        .options(joinedload(MaintenanceRecord.machine))
        .where(MaintenanceRecord.id == record.id)
    )
    assert loaded is not None
    return BreakdownResponse(
        record=_to_maintenance_out(loaded),
        machine_status=machine.status,
        affected_bookings=[AffectedBookingOut(**item) for item in affected],
    )


@router.post("", response_model=MaintenanceRecordOut, status_code=status.HTTP_201_CREATED)
def schedule_maintenance_endpoint(
    payload: MaintenanceCreateRequest,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> MaintenanceRecordOut:
    record = schedule_maintenance(
        db,
        machine_id=payload.machine_id,
        kind=payload.kind,
        description=payload.description,
        actor=admin,
    )
    loaded = db.scalar(
        select(MaintenanceRecord)
        .options(joinedload(MaintenanceRecord.machine))
        .where(MaintenanceRecord.id == record.id)
    )
    assert loaded is not None
    return _to_maintenance_out(loaded)


@router.patch("/{record_id}/complete", response_model=MaintenanceRecordOut)
def complete_maintenance_endpoint(
    record_id: int,
    payload: MaintenanceCompleteRequest,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> MaintenanceRecordOut:
    record = complete_maintenance(
        db,
        record_id=record_id,
        parts_used=payload.parts_used,
        cost=payload.cost,
        engine_hours_at=payload.engine_hours_at,
    )
    loaded = db.scalar(
        select(MaintenanceRecord)
        .options(joinedload(MaintenanceRecord.machine))
        .where(MaintenanceRecord.id == record.id)
    )
    assert loaded is not None
    return _to_maintenance_out(loaded)


@router.get("", response_model=PaginatedResponse[MaintenanceRecordOut])
def list_maintenance_records(
    record_status: str | None = Query(default=None, alias="status"),
    machine_id: int | None = Query(default=None, gt=0),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[MaintenanceRecordOut]:
    stmt = select(MaintenanceRecord).options(joinedload(MaintenanceRecord.machine))
    count_stmt = select(func.count()).select_from(MaintenanceRecord)

    if record_status is not None:
        stmt = stmt.where(MaintenanceRecord.status == record_status)
        count_stmt = count_stmt.where(MaintenanceRecord.status == record_status)
    if machine_id is not None:
        stmt = stmt.where(MaintenanceRecord.machine_id == machine_id)
        count_stmt = count_stmt.where(MaintenanceRecord.machine_id == machine_id)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(
        stmt.order_by(MaintenanceRecord.id.desc()).limit(limit).offset(offset)
    ).all()
    return PaginatedResponse(
        items=[_to_maintenance_out(row) for row in rows],
        total=total,
    )
