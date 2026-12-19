from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.errors import APIError
from app.models.booking import Allocation, Booking
from app.models.farmer import Farmer
from app.models.fleet import Machine
from app.models.maintenance import MaintenanceRecord, Notification
from app.models.user import User
from app.services.booking_service import transition_booking


def report_breakdown(
    db: Session,
    *,
    machine_id: int,
    description: str,
    actor: User,
    now: datetime | None = None,
) -> tuple[MaintenanceRecord, Machine, list[dict[str, int | str]]]:
    machine = db.get(Machine, machine_id)
    if machine is None:
        raise APIError(404, "Machine not found", "MACHINE_NOT_FOUND")

    current_time = now or datetime.now(timezone.utc)

    record = MaintenanceRecord(
        machine_id=machine.id,
        kind="breakdown",
        status="open",
        description=description,
        reported_by=actor.id,
        started_at=current_time,
        engine_hours_at=machine.engine_hours,
    )
    db.add(record)
    machine.status = "broken"

    active_allocs = db.scalars(
        select(Allocation)
        .options(joinedload(Allocation.booking).joinedload(Booking.farmer))
        .where(
            Allocation.machine_id == machine.id,
            Allocation.status == "active",
        )
    ).all()

    affected_bookings: list[dict[str, int | str]] = []
    notified_farmer_users: set[int] = set()

    for alloc in active_allocs:
        if alloc.slot is None or alloc.slot.upper is None:
            continue
        if alloc.slot.upper <= current_time:
            continue
        if alloc.booking.status != "allocated":
            continue

        transition_booking(db, alloc.booking, "requested", actor)
        affected_bookings.append(
            {
                "booking_id": alloc.booking.id,
                "allocation_id": alloc.id,
                "farmer_id": alloc.booking.farmer_id,
                "status": alloc.booking.status,
            }
        )

        farmer_user_id = alloc.booking.farmer.user_id
        if farmer_user_id not in notified_farmer_users:
            notified_farmer_users.add(farmer_user_id)
            db.add(
                Notification(
                    user_id=farmer_user_id,
                    message=(
                        f"Booking #{alloc.booking.id} was returned to requested because "
                        f"machine {machine.name} reported a breakdown."
                    ),
                )
            )

    # Notify admin users (acting as the mechanic/dispatch role).
    admin_ids = db.scalars(
        select(User.id).where(User.role == "admin", User.is_active.is_(True))
    ).all()
    for admin_id in admin_ids:
        db.add(
            Notification(
                user_id=admin_id,
                message=(
                    f"Breakdown reported on {machine.name}: {description} "
                    f"({len(affected_bookings)} future booking(s) need reallocation)."
                ),
            )
        )

    db.commit()
    db.refresh(record)
    db.refresh(machine)
    return record, machine, affected_bookings


def schedule_maintenance(
    db: Session,
    *,
    machine_id: int,
    kind: str,
    description: str,
    actor: User,
) -> MaintenanceRecord:
    machine = db.get(Machine, machine_id)
    if machine is None:
        raise APIError(404, "Machine not found", "MACHINE_NOT_FOUND")

    record = MaintenanceRecord(
        machine_id=machine.id,
        kind=kind,
        status="open",
        description=description,
        reported_by=actor.id,
        engine_hours_at=machine.engine_hours,
    )
    db.add(record)
    machine.status = "maintenance" if kind == "service" else "broken"
    db.commit()
    db.refresh(record)
    return record


def complete_maintenance(
    db: Session,
    *,
    record_id: int,
    parts_used: str | None,
    cost: Decimal | None,
    engine_hours_at: Decimal | None,
) -> MaintenanceRecord:
    record = db.scalar(
        select(MaintenanceRecord)
        .options(joinedload(MaintenanceRecord.machine))
        .where(MaintenanceRecord.id == record_id)
    )
    if record is None:
        raise APIError(404, "Maintenance record not found", "MAINTENANCE_NOT_FOUND")
    if record.status != "open":
        raise APIError(409, "Maintenance record is already closed", "MAINTENANCE_ALREADY_DONE")

    record.status = "done"
    record.ended_at = datetime.now(timezone.utc)
    if parts_used is not None:
        record.parts_used = parts_used
    if cost is not None:
        record.cost = cost
    if engine_hours_at is not None:
        record.engine_hours_at = engine_hours_at

    record.machine.status = "available"
    if record.kind == "service":
        record.machine.last_service_hours = (
            engine_hours_at if engine_hours_at is not None else record.machine.engine_hours
        )

    db.commit()
    db.refresh(record)
    return record
