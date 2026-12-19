"""Repeatable demo scenario seeder for allocation testing (Task D3).

Usage (from backend/):
    python -m app.seed_demo

Creates a repeatable morning contention scenario:
- 6 villages (from Indore-area coordinates)
- 12 farmers across the 6 villages (including 1 with Village Group A 5% discount)
- 4 available tractors + 1 tractor under maintenance + 2 available seed drills
- 4 available operators + 2 operators on leave (is_available=False)
- 12 requested bookings for the same morning (09:00 IST), including 1 high-priority
  and 1 group-rate booking.
"""

from __future__ import annotations

import os
import secrets
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from pathlib import Path

from dotenv import load_dotenv
from pwdlib import PasswordHash
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import SessionLocal
from app.models import (
    Allocation,
    Booking,
    Farmer,
    Field,
    GroupRate,
    Job,
    Machine,
    MachineType,
    MaintenanceRecord,
    Operator,
    User,
    Village,
)
from app.seed import seed_group_rate, seed_machine_types, seed_villages
from app.services.allocation_engine import IST

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

DEMO_TAG = "DEMO_SCENARIO_D3"
password_hasher = PasswordHash.recommended()


def _upsert_user(
    db: Session,
    *,
    name: str,
    phone: str,
    role: str,
    password_hash: str,
) -> User:
    user = db.scalar(select(User).where(User.phone == phone))
    if user is None:
        user = User(
            name=name,
            phone=phone,
            password_hash=password_hash,
            role=role,
            is_active=True,
        )
        db.add(user)
        db.flush()
    return user


def seed_demo_scenario(
    db: Session,
    *,
    target_date: date | None = None,
    phone_prefix: str = "97",
) -> dict[str, object]:
    scenario_date = target_date or (datetime.now(IST).date() + timedelta(days=1))
    morning_utc = datetime.combine(scenario_date, time(9, 0), tzinfo=IST).astimezone(timezone.utc)

    demo_password = os.getenv("SEED_DEMO_PASSWORD") or secrets.token_urlsafe(16)
    demo_hash = password_hasher.hash(demo_password)

    villages = seed_villages(db)[:6]
    group_rate = seed_group_rate(db)
    machine_types = seed_machine_types(db)

    tractor_mt = machine_types["tractor_rotavator"]
    drill_mt = machine_types["seed_drill"]

    # Clean up previous D3 bookings/allocations/jobs so re-runs are repeatable.
    old_booking_ids = list(
        db.scalars(select(Booking.id).where(Booking.notes == DEMO_TAG)).all()
    )
    if old_booking_ids:
        db.execute(delete(Job).where(Job.booking_id.in_(old_booking_ids)))
        db.execute(delete(Allocation).where(Allocation.booking_id.in_(old_booking_ids)))
        db.execute(delete(Booking).where(Booking.id.in_(old_booking_ids)))
        db.flush()

    reporter = _upsert_user(
        db,
        name="D3 Demo Admin",
        phone=f"{phone_prefix}00000001",
        role="admin",
        password_hash=demo_hash,
    )

    # 4 available tractors + 1 tractor under maintenance + 2 available seed drills.
    tractors_avail: list[Machine] = []
    for idx in range(1, 5):
        name = f"D3 Tractor Avail {idx}"
        machine = db.scalar(select(Machine).where(Machine.name == name))
        if machine is None:
            machine = Machine(
                machine_type_id=tractor_mt.id,
                name=name,
                registration=f"D3TR{idx:02d}",
                status="available",
                home_village_id=villages[(idx - 1) % len(villages)].id,
            )
            db.add(machine)
            db.flush()
        else:
            machine.status = "available"
        tractors_avail.append(machine)

    maint_name = "D3 Tractor Maint 05"
    tractor_maint = db.scalar(select(Machine).where(Machine.name == maint_name))
    if tractor_maint is None:
        tractor_maint = Machine(
            machine_type_id=tractor_mt.id,
            name=maint_name,
            registration="D3TR05",
            status="maintenance",
            home_village_id=villages[4 % len(villages)].id,
        )
        db.add(tractor_maint)
        db.flush()
    else:
        tractor_maint.status = "maintenance"

    open_maint = db.scalar(
        select(MaintenanceRecord).where(
            MaintenanceRecord.machine_id == tractor_maint.id,
            MaintenanceRecord.status == "open",
        )
    )
    if open_maint is None:
        db.add(
            MaintenanceRecord(
                machine_id=tractor_maint.id,
                kind="service",
                status="open",
                description="D3 demo scheduled service",
                reported_by=reporter.id,
            )
        )

    seed_drills: list[Machine] = []
    for idx in range(1, 3):
        name = f"D3 Seed Drill {idx}"
        machine = db.scalar(select(Machine).where(Machine.name == name))
        if machine is None:
            machine = Machine(
                machine_type_id=drill_mt.id,
                name=name,
                registration=f"D3SD{idx:02d}",
                status="available",
                home_village_id=villages[(idx - 1) % len(villages)].id,
            )
            db.add(machine)
            db.flush()
        else:
            machine.status = "available"
        seed_drills.append(machine)

    # 4 available operators + 2 operators on leave (is_available=False).
    operators_avail: list[Operator] = []
    operators_leave: list[Operator] = []
    for idx in range(1, 7):
        on_leave = idx > 4
        op_user = _upsert_user(
            db,
            name=f"D3 Operator {idx}" + (" (Leave)" if on_leave else ""),
            phone=f"{phone_prefix}100000{idx:02d}",
            role="operator",
            password_hash=demo_hash,
        )
        op = db.scalar(select(Operator).where(Operator.user_id == op_user.id))
        if op is None:
            op = Operator(
                user_id=op_user.id,
                home_village_id=villages[(idx - 1) % len(villages)].id,
                skills=["tractor_rotavator", "seed_drill"],
                daily_wage=Decimal("650.00"),
                is_available=not on_leave,
            )
            db.add(op)
            db.flush()
        else:
            op.is_available = not on_leave
            op.skills = ["tractor_rotavator", "seed_drill"]
        if on_leave:
            operators_leave.append(op)
        else:
            operators_avail.append(op)

    # 12 farmers across 6 villages (2 per village); farmer #2 has Village Group A rate.
    farmers: list[Farmer] = []
    fields: list[Field] = []
    for idx in range(1, 13):
        village = villages[(idx - 1) % len(villages)]
        f_user = _upsert_user(
            db,
            name=f"D3 Farmer {idx}",
            phone=f"{phone_prefix}200000{idx:02d}",
            role="farmer",
            password_hash=demo_hash,
        )
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == f_user.id))
        if farmer is None:
            farmer = Farmer(
                user_id=f_user.id,
                village_id=village.id,
                group_rate_id=group_rate.id if idx == 2 else None,
            )
            db.add(farmer)
            db.flush()
        elif idx == 2:
            farmer.group_rate_id = group_rate.id

        field_name = f"D3 Plot {idx}"
        field = db.scalar(
            select(Field).where(Field.farmer_id == farmer.id, Field.name == field_name)
        )
        if field is None:
            field = Field(
                farmer_id=farmer.id,
                village_id=village.id,
                name=field_name,
                area_acres=Decimal("4.00"),
                crop_type="soybean",
            )
            db.add(field)
            db.flush()
        farmers.append(farmer)
        fields.append(field)

    # 12 bookings for the same morning: 8 tractor_rotavator (4 hrs each) + 4 seed_drill (4 acres each).
    # Booking #1 is high-priority (priority=1); booking #2 is the group-rate farmer's booking.
    bookings: list[Booking] = []
    for idx in range(12):
        is_tractor = idx < 8
        mt = tractor_mt if is_tractor else drill_mt
        qty = Decimal("4.00")
        duration = 240 if is_tractor else 180
        booking = Booking(
            farmer_id=farmers[idx].id,
            field_id=fields[idx].id,
            machine_type_id=mt.id,
            requested_start=morning_utc,
            estimated_duration_minutes=duration,
            estimated_quantity=qty,
            priority=1 if idx == 0 else 2,
            status="requested",
            notes=DEMO_TAG,
        )
        db.add(booking)
        db.flush()
        bookings.append(booking)

    return {
        "date": scenario_date,
        "admin": reporter,
        "villages": villages,
        "farmers": farmers,
        "tractors_avail": tractors_avail,
        "tractor_maint": tractor_maint,
        "seed_drills": seed_drills,
        "operators_avail": operators_avail,
        "operators_leave": operators_leave,
        "bookings": bookings,
    }


def main() -> None:
    with SessionLocal() as db:
        summary = seed_demo_scenario(db)
        db.commit()
        bookings = summary["bookings"]
        assert isinstance(bookings, list)
        print(
            "SEED_DEMO_OK "
            f"date={summary['date']} "
            f"bookings={len(bookings)} "
            f"tractor_maint_id={summary['tractor_maint'].id}"  # type: ignore[attr-defined]
        )


if __name__ == "__main__":
    main()
