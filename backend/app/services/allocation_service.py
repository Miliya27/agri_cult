from __future__ import annotations

import math
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal

from psycopg.types.range import TimestamptzRange
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.errors import APIError
from app.models.booking import Allocation, Booking
from app.models.farmer import Farmer, Field
from app.models.fleet import Machine, MachineType, Operator
from app.models.job import Job
from app.models.location import Village, VillageDistance
from app.models.maintenance import MaintenanceRecord
from app.models.user import User
from app.services.allocation_engine import (
    IST,
    AllocationResult,
    BookingRequest,
    BusyInterval,
    MachineInfo,
    OperatorInfo,
    TravelTimeFn,
    find_allocation,
    order_bookings_for_batch,
)
try:
    from app.services.booking_service import transition_booking
except ImportError:
    _ALLOWED = {
        "requested": frozenset({"allocated", "rejected", "cancelled"}),
        "allocated": frozenset({"in_progress", "cancelled", "requested"}),
    }

    def transition_booking(
        db: Session,
        booking: Booking,
        new_status: str,
        actor: User,
    ) -> Booking:
        if new_status not in _ALLOWED.get(booking.status, frozenset()):
            raise APIError(
                409,
                f"Cannot transition booking from '{booking.status}' to '{new_status}'",
                "INVALID_TRANSITION",
            )
        prev = booking.status
        booking.status = new_status
        if prev == "allocated" and new_status in {"cancelled", "rejected", "requested"}:
            for alloc in db.scalars(
                select(Allocation).where(
                    Allocation.booking_id == booking.id, Allocation.status == "active"
                )
            ).all():
                alloc.status = "released"
        db.flush()
        return booking


def _haversine_minutes(lat1: Decimal, lon1: Decimal, lat2: Decimal, lon2: Decimal) -> int:
    if lat1 == lat2 and lon1 == lon2:
        return 0
    radius_km = 6371.0
    phi1, phi2 = math.radians(float(lat1)), math.radians(float(lat2))
    dphi = math.radians(float(lat2 - lat1))
    dlambda = math.radians(float(lon2 - lon1))
    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    )
    distance_km = 2 * radius_km * math.asin(math.sqrt(a))
    return max(10, round((distance_km / 30.0) * 60))


def build_travel_fn(db: Session) -> TravelTimeFn:
    villages = {
        v.id: (v.latitude, v.longitude)
        for v in db.scalars(select(Village)).all()
    }
    distances = {
        (row.from_village_id, row.to_village_id): row.travel_minutes
        for row in db.scalars(select(VillageDistance)).all()
    }

    def travel_fn(village_a: int, village_b: int) -> int:
        if village_a == village_b:
            return 0
        direct = distances.get((village_a, village_b))
        if direct is not None:
            return direct
        coords_a = villages.get(village_a)
        coords_b = villages.get(village_b)
        if coords_a is None or coords_b is None:
            return 30
        return _haversine_minutes(coords_a[0], coords_a[1], coords_b[0], coords_b[1])

    return travel_fn


def _load_served_counts(db: Session) -> dict[int, int]:
    rows = db.execute(
        select(Booking.farmer_id, func.count(Booking.id))
        .where(
            Booking.status.in_(
                ("allocated", "in_progress", "completed", "billed", "closed")
            )
        )
        .group_by(Booking.farmer_id)
    ).all()
    return {farmer_id: count for farmer_id, count in rows}


def _load_open_maintenance_kinds(db: Session) -> dict[int, str]:
    rows = db.scalars(
        select(MaintenanceRecord).where(MaintenanceRecord.status == "open")
    ).all()
    return {
        row.machine_id: ("maintenance" if row.kind == "service" else "broken")
        for row in rows
    }


def _load_busy_intervals(
    db: Session,
) -> tuple[dict[int, list[BusyInterval]], dict[int, list[BusyInterval]]]:
    active_allocs = db.scalars(
        select(Allocation)
        .options(joinedload(Allocation.booking).joinedload(Booking.field))
        .where(Allocation.status == "active")
    ).all()
    busy_machine: dict[int, list[BusyInterval]] = {}
    busy_operator: dict[int, list[BusyInterval]] = {}
    for alloc in active_allocs:
        if alloc.slot is None or alloc.slot.lower is None or alloc.slot.upper is None:
            continue
        interval = BusyInterval(
            start=alloc.slot.lower,
            end=alloc.slot.upper,
            village_id=alloc.booking.field.village_id,
        )
        busy_machine.setdefault(alloc.machine_id, []).append(interval)
        if alloc.operator_id is not None:
            busy_operator.setdefault(alloc.operator_id, []).append(interval)
    return busy_machine, busy_operator


def _load_last_7_day_hours(db: Session, now: datetime) -> dict[int, float]:
    cutoff = now - timedelta(days=7)
    allocs = db.scalars(
        select(Allocation).where(
            Allocation.status == "active",
            Allocation.slot.overlaps(TimestamptzRange(cutoff, now, "[)")),
        )
    ).all()
    hours: dict[int, float] = {}
    for alloc in allocs:
        if alloc.slot and alloc.slot.lower and alloc.slot.upper:
            duration_h = (alloc.slot.upper - alloc.slot.lower).total_seconds() / 3600.0
            hours[alloc.machine_id] = hours.get(alloc.machine_id, 0.0) + duration_h
    return hours


def _load_machines_and_operators(
    db: Session,
    machine_type: MachineType,
    open_maint: dict[int, str],
) -> tuple[list[MachineInfo], list[OperatorInfo]]:
    machines = db.scalars(
        select(Machine).where(Machine.machine_type_id == machine_type.id)
    ).all()
    machine_infos = [
        MachineInfo(
            id=m.id,
            name=m.name,
            machine_type_code=machine_type.code,
            status=open_maint.get(m.id, m.status),
            home_village_id=m.home_village_id,
            needs_operator=machine_type.needs_operator,
        )
        for m in machines
    ]

    operators = db.scalars(
        select(Operator)
        .join(Operator.user)
        .options(joinedload(Operator.user))
        .where(User.is_active.is_(True))
    ).all()
    operator_infos = [
        OperatorInfo(
            id=op.id,
            name=op.user.name,
            home_village_id=op.home_village_id,
            skills=tuple(op.skills),
            is_available=op.is_available,
        )
        for op in operators
        if machine_type.code in op.skills
    ]
    return machine_infos, operator_infos


def _to_booking_request(booking: Booking, served_counts: dict[int, int]) -> BookingRequest:
    return BookingRequest(
        booking_id=booking.id,
        farmer_id=booking.farmer_id,
        village_id=booking.field.village_id,
        machine_type_code=booking.machine_type.code,
        billing_unit=booking.machine_type.billing_unit,
        estimated_quantity=booking.estimated_quantity,
        requested_start=booking.requested_start,
        priority=booking.priority,
        estimated_duration_minutes=booking.estimated_duration_minutes,
        farmer_served_count=served_counts.get(booking.farmer_id, 0),
    )


def suggest_for_booking(
    db: Session,
    booking_id: int,
    now: datetime | None = None,
) -> AllocationResult:
    booking = db.scalar(
        select(Booking)
        .options(joinedload(Booking.field), joinedload(Booking.machine_type))
        .where(Booking.id == booking_id)
    )
    if booking is None:
        raise APIError(404, "Booking not found", "BOOKING_NOT_FOUND")
    if booking.status != "requested":
        raise APIError(
            409,
            f"Booking must be in 'requested' status to suggest allocation (got '{booking.status}')",
            "INVALID_TRANSITION",
        )

    current_time = now or datetime.now(timezone.utc)
    travel_fn = build_travel_fn(db)
    served_counts = _load_served_counts(db)
    open_maint = _load_open_maintenance_kinds(db)
    busy_machine, busy_operator = _load_busy_intervals(db)
    _ = _load_last_7_day_hours(db, current_time)
    machine_infos, operator_infos = _load_machines_and_operators(
        db, booking.machine_type, open_maint
    )

    return find_allocation(
        booking=_to_booking_request(booking, served_counts),
        machines=machine_infos,
        operators=operator_infos,
        busy_machine=busy_machine,
        busy_operator=busy_operator,
        travel_fn=travel_fn,
        now=current_time,
    )


def _compute_fresh_alternatives(
    db: Session,
    booking: Booking,
    now: datetime,
) -> list[dict[str, object]]:
    travel_fn = build_travel_fn(db)
    served_counts = _load_served_counts(db)
    open_maint = _load_open_maintenance_kinds(db)
    busy_machine, busy_operator = _load_busy_intervals(db)
    machine_infos, operator_infos = _load_machines_and_operators(
        db, booking.machine_type, open_maint
    )
    result = find_allocation(
        booking=_to_booking_request(booking, served_counts),
        machines=machine_infos,
        operators=operator_infos,
        busy_machine=busy_machine,
        busy_operator=busy_operator,
        travel_fn=travel_fn,
        now=now,
    )
    candidates = []
    if result.suggestion is not None:
        candidates.append(result.suggestion)
    candidates.extend(result.alternatives)
    return [
        {
            "machine_id": c.machine_id,
            "machine_name": c.machine_name,
            "operator_id": c.operator_id,
            "operator_name": c.operator_name,
            "slot_start": c.slot_start.isoformat().replace("+00:00", "Z"),
            "slot_end": c.slot_end.isoformat().replace("+00:00", "Z"),
            "travel_buffer_minutes": c.travel_buffer_minutes,
            "score": c.score,
            "reason": c.reason,
        }
        for c in candidates[:3]
    ]


def confirm_allocation(
    db: Session,
    *,
    booking_id: int,
    machine_id: int,
    operator_id: int | None,
    slot_start: datetime,
    slot_end: datetime,
    actor: User,
) -> tuple[Allocation, Job]:
    if slot_end <= slot_start:
        raise APIError(400, "slot_end must be after slot_start", "INVALID_SLOT")

    booking = db.scalar(
        select(Booking)
        .options(joinedload(Booking.field), joinedload(Booking.machine_type))
        .where(Booking.id == booking_id)
    )
    if booking is None:
        raise APIError(404, "Booking not found", "BOOKING_NOT_FOUND")
    if booking.status != "requested":
        raise APIError(
            409,
            f"Booking must be in 'requested' status to confirm allocation (got '{booking.status}')",
            "INVALID_TRANSITION",
        )

    machine = db.get(Machine, machine_id)
    if machine is None:
        raise APIError(404, "Machine not found", "MACHINE_NOT_FOUND")
    if machine.machine_type_id != booking.machine_type_id:
        raise APIError(400, "Machine does not match booking machine type", "MACHINE_TYPE_MISMATCH")

    open_maint = _load_open_maintenance_kinds(db)
    effective_status = open_maint.get(machine.id, machine.status)
    if effective_status != "available":
        raise APIError(409, f"Machine is under {effective_status}", "MACHINE_UNAVAILABLE")

    if booking.machine_type.needs_operator and operator_id is None:
        raise APIError(400, "Operator is required for this machine type", "OPERATOR_REQUIRED")

    if operator_id is not None:
        operator = db.get(Operator, operator_id)
        if operator is None:
            raise APIError(404, "Operator not found", "OPERATOR_NOT_FOUND")
        if not operator.is_available:
            raise APIError(409, "Operator is unavailable", "OPERATOR_UNAVAILABLE")

    travel_fn = build_travel_fn(db)
    busy_machine, _ = _load_busy_intervals(db)
    prior_intervals = [b for b in busy_machine.get(machine.id, []) if b.end <= slot_start]
    origin_village = (
        max(prior_intervals, key=lambda b: b.end).village_id
        if prior_intervals
        else machine.home_village_id
    )
    travel_buffer = travel_fn(origin_village, booking.field.village_id)
    buffered_start = slot_start - timedelta(minutes=travel_buffer)
    slot_range = TimestamptzRange(buffered_start, slot_end, "[)")

    existing_job = db.scalar(
        select(Job)
        .options(
            joinedload(Job.allocation),
            joinedload(Job.photos),
            joinedload(Job.fuel_logs),
        )
        .where(Job.booking_id == booking.id)
    )
    if existing_job is not None:
        if existing_job.status != "assigned":
            raise APIError(
                409,
                f"Cannot reallocate booking with job in '{existing_job.status}' status",
                "JOB_ALREADY_EXECUTED",
            )
        if (
            existing_job.started_at is not None
            or existing_job.completed_at is not None
            or existing_job.start_meter is not None
            or existing_job.end_meter is not None
            or existing_job.photos
            or existing_job.fuel_logs
        ):
            raise APIError(
                409,
                "Cannot reallocate booking with existing job execution evidence",
                "JOB_ALREADY_EXECUTED",
            )
        if existing_job.allocation.status == "active":
            raise APIError(
                409,
                "Booking already has an active allocation",
                "ALLOCATION_ALREADY_ACTIVE",
            )

    try:
        transition_booking(db, booking, "allocated", actor)
        allocation = Allocation(
            booking_id=booking.id,
            machine_id=machine.id,
            operator_id=operator_id,
            slot=slot_range,
            travel_buffer_minutes=travel_buffer,
            score=None,
            reason="Confirmed by admin",
            status="active",
        )
        db.add(allocation)
        db.flush()

        if existing_job is not None:
            existing_job.allocation_id = allocation.id
            existing_job.status = "assigned"
            job = existing_job
        else:
            job = Job(
                booking_id=booking.id,
                allocation_id=allocation.id,
                status="assigned",
            )
            db.add(job)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        orig_msg = str(exc.orig)
        is_slot_conflict = any(
            name in orig_msg
            for name in (
                "no_machine_overlap",
                "no_operator_overlap",
                "uq_allocations_active_booking",
            )
        )
        if is_slot_conflict:
            reloaded_booking = db.scalar(
                select(Booking)
                .options(joinedload(Booking.field), joinedload(Booking.machine_type))
                .where(Booking.id == booking_id)
            )
            alternatives = (
                _compute_fresh_alternatives(db, reloaded_booking, datetime.now(timezone.utc))
                if reloaded_booking is not None
                else []
            )
            raise APIError(
                409,
                "Slot conflicts with an existing active allocation",
                "SLOT_CONFLICT",
                extra={"alternatives": alternatives},
            ) from exc
        raise APIError(
            409,
            "Database integrity conflict while confirming allocation",
            "INTEGRITY_CONFLICT",
        ) from exc

    db.refresh(allocation)
    db.refresh(job)
    return allocation, job


def suggest_batch(
    db: Session,
    target_date: date,
    now: datetime | None = None,
) -> list[AllocationResult]:
    day_start_utc = datetime.combine(target_date, time(0, 0), tzinfo=IST).astimezone(timezone.utc)
    day_end_utc = datetime.combine(
        target_date + timedelta(days=1), time(0, 0), tzinfo=IST
    ).astimezone(timezone.utc)

    bookings = db.scalars(
        select(Booking)
        .options(joinedload(Booking.field), joinedload(Booking.machine_type))
        .where(
            Booking.status == "requested",
            Booking.requested_start >= day_start_utc,
            Booking.requested_start < day_end_utc,
        )
    ).all()

    if not bookings:
        return []

    current_time = now or datetime.now(timezone.utc)
    travel_fn = build_travel_fn(db)
    served_counts = _load_served_counts(db)
    open_maint = _load_open_maintenance_kinds(db)
    busy_machine, busy_operator = _load_busy_intervals(db)

    requests = [_to_booking_request(b, served_counts) for b in bookings]
    ordered_requests = order_bookings_for_batch(requests, served_counts)
    bookings_by_id = {b.id: b for b in bookings}

    results: list[AllocationResult] = []
    for req in ordered_requests:
        booking = bookings_by_id[req.booking_id]
        machine_infos, operator_infos = _load_machines_and_operators(
            db, booking.machine_type, open_maint
        )
        res = find_allocation(
            booking=BookingRequest(
                booking_id=req.booking_id,
                farmer_id=req.farmer_id,
                village_id=req.village_id,
                machine_type_code=req.machine_type_code,
                billing_unit=req.billing_unit,
                estimated_quantity=req.estimated_quantity,
                requested_start=req.requested_start,
                priority=req.priority,
                estimated_duration_minutes=req.estimated_duration_minutes,
                farmer_served_count=served_counts.get(req.farmer_id, 0),
            ),
            machines=machine_infos,
            operators=operator_infos,
            busy_machine=busy_machine,
            busy_operator=busy_operator,
            travel_fn=travel_fn,
            now=current_time,
        )
        results.append(res)

        # Reserve the suggested slot in memory so subsequent batch items do not collide.
        if res.suggestion is not None:
            sug = res.suggestion
            buffered_start = sug.slot_start - timedelta(minutes=sug.travel_buffer_minutes)
            interval = BusyInterval(buffered_start, sug.slot_end, req.village_id)
            busy_machine.setdefault(sug.machine_id, []).append(interval)
            if sug.operator_id is not None:
                busy_operator.setdefault(sug.operator_id, []).append(interval)
            served_counts[req.farmer_id] = served_counts.get(req.farmer_id, 0) + 1

    return results


def release_allocation(db: Session, allocation_id: int, actor: User) -> Allocation:
    allocation = db.scalar(
        select(Allocation)
        .options(joinedload(Allocation.booking))
        .where(Allocation.id == allocation_id)
    )
    if allocation is None:
        raise APIError(404, "Allocation not found", "ALLOCATION_NOT_FOUND")
    if allocation.status != "active":
        raise APIError(409, "Allocation is already released", "ALLOCATION_NOT_ACTIVE")

    transition_booking(db, allocation.booking, "requested", actor)
    db.commit()
    db.refresh(allocation)
    return allocation


def list_schedule_entries(
    db: Session,
    from_dt: datetime,
    to_dt: datetime,
) -> list[Allocation]:
    window = TimestamptzRange(from_dt, to_dt, "[)")
    return list(
        db.scalars(
            select(Allocation)
            .options(
                joinedload(Allocation.machine),
                joinedload(Allocation.operator).joinedload(Operator.user),
                joinedload(Allocation.booking)
                .joinedload(Booking.field)
                .joinedload(Field.village),
                joinedload(Allocation.booking)
                .joinedload(Booking.farmer)
                .joinedload(Farmer.user),
            )
            .where(Allocation.status == "active", Allocation.slot.overlaps(window))
            .order_by(Allocation.slot)
        ).all()
    )


def explain_allocation(
    db: Session,
    booking_id: int,
    now: datetime | None = None,
) -> tuple[Booking, Allocation | None, AllocationResult]:
    booking = db.scalar(
        select(Booking)
        .options(
            joinedload(Booking.field),
            joinedload(Booking.machine_type),
            joinedload(Booking.allocations),
        )
        .where(Booking.id == booking_id)
    )
    if booking is None:
        raise APIError(404, "Booking not found", "BOOKING_NOT_FOUND")

    active_alloc = next(
        (a for a in booking.allocations if a.status == "active"),
        booking.allocations[-1] if booking.allocations else None,
    )

    current_time = now or booking.requested_start
    travel_fn = build_travel_fn(db)
    served_counts = _load_served_counts(db)
    open_maint = _load_open_maintenance_kinds(db)
    busy_machine, busy_operator = _load_busy_intervals(db)

    # Exclude this booking's own active slot when computing why other machines were rejected.
    if active_alloc is not None and active_alloc.status == "active" and active_alloc.slot:
        own_start, own_end = active_alloc.slot.lower, active_alloc.slot.upper
        busy_machine[active_alloc.machine_id] = [
            b
            for b in busy_machine.get(active_alloc.machine_id, [])
            if not (b.start == own_start and b.end == own_end)
        ]
        if active_alloc.operator_id is not None:
            busy_operator[active_alloc.operator_id] = [
                b
                for b in busy_operator.get(active_alloc.operator_id, [])
                if not (b.start == own_start and b.end == own_end)
            ]

    machine_infos, operator_infos = _load_machines_and_operators(
        db, booking.machine_type, open_maint
    )
    result = find_allocation(
        booking=_to_booking_request(booking, served_counts),
        machines=machine_infos,
        operators=operator_infos,
        busy_machine=busy_machine,
        busy_operator=busy_operator,
        travel_fn=travel_fn,
        now=current_time,
    )
    return booking, active_alloc, result
