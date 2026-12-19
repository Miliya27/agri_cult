from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import require_role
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


@router.post("/breakdown", response_model=BreakdownResponse, status_code=status.HTTP_201_CREATED)
def report_breakdown_endpoint(
    payload: BreakdownCreateRequest,
    actor: User = Depends(require_role("operator", "admin")),
    db: Session = Depends(get_db),
) -> BreakdownResponse:
    record, machine, affected = report_breakdown(
        db,
        machine_id=payload.machine_id,
        description=payload.description,
        actor=actor,
    )
    return BreakdownResponse(
        record=MaintenanceRecordOut.model_validate(record),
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
    return MaintenanceRecordOut.model_validate(record)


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
    return MaintenanceRecordOut.model_validate(record)


@router.get("", response_model=PaginatedResponse[MaintenanceRecordOut])
def list_maintenance_records(
    record_status: str | None = Query(default=None, alias="status"),
    machine_id: int | None = Query(default=None, gt=0),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[MaintenanceRecordOut]:
    stmt = select(MaintenanceRecord)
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
        items=[MaintenanceRecordOut.model_validate(row) for row in rows],
        total=total,
    )
