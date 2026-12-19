"""Idempotent demo seed script for Dharti.

Usage (from backend/):
    python -m app.seed

Requires SEED_ADMIN_PASSWORD in the environment (or backend/.env) when creating
the admin user (phone 9000000001). Optional SEED_DEMO_PASSWORD sets the password
for newly created demo farmer/operator accounts; otherwise a random token is used.
"""

from __future__ import annotations

import math
import os
import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

from dotenv import load_dotenv
from psycopg.types.range import TimestamptzRange
from pwdlib import PasswordHash
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import SessionLocal
from app.models import (
    Allocation,
    Booking,
    Farmer,
    Field,
    GroupRate,
    Invoice,
    Job,
    Machine,
    MachineType,
    Operator,
    Payment,
    User,
    Village,
    VillageDistance,
)

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

ADMIN_PHONE = "9000000001"
GROUP_RATE_NAME = "Village Group A"
GROUP_RATE_DISCOUNT = Decimal("5.00")
TWO_PLACES = Decimal("0.01")

password_hasher = PasswordHash.recommended()

VILLAGES_DATA: list[tuple[str, Decimal, Decimal]] = [
    ("Sanwer", Decimal("22.976300"), Decimal("75.830400")),
    ("Depalpur", Decimal("22.851100"), Decimal("75.541900")),
    ("Mhow", Decimal("22.552400"), Decimal("75.756500")),
    ("Hatod", Decimal("22.796600"), Decimal("75.741200")),
    ("Rau", Decimal("22.633100"), Decimal("75.805500")),
    ("Manglia", Decimal("22.828600"), Decimal("75.941200")),
    ("Kshipra", Decimal("22.864400"), Decimal("75.983900")),
    ("Betma", Decimal("22.688900"), Decimal("75.616700")),
    ("Simrol", Decimal("22.523600"), Decimal("75.925800")),
    ("Gautampura", Decimal("22.989600"), Decimal("75.515000")),
    ("Kampel", Decimal("22.658100"), Decimal("76.028200")),
    ("Choral", Decimal("22.444700"), Decimal("75.940300")),
]

# All 5 machine types from docs/SCHEMA.md (straw_reaper rate is ASSUMED and editable).
MACHINE_TYPES_DATA: list[dict[str, object]] = [
    {
        "code": "tractor_rotavator",
        "name": "Tractor + Rotavator",
        "billing_unit": "hour",
        "rate": Decimal("1000.00"),
        "deposit": Decimal("0.00"),
        "service_interval_hours": 250,
        "needs_operator": True,
    },
    {
        "code": "seed_drill",
        "name": "Seed Drill",
        "billing_unit": "acre",
        "rate": Decimal("900.00"),
        "deposit": Decimal("0.00"),
        "service_interval_hours": 300,
        "needs_operator": True,
    },
    {
        "code": "combine_harvester",
        "name": "Combine Harvester",
        "billing_unit": "acre",
        "rate": Decimal("2000.00"),
        "deposit": Decimal("0.00"),
        "service_interval_hours": 200,
        "needs_operator": True,
    },
    {
        "code": "straw_reaper",
        "name": "Straw Reaper (Assumed Rate)",
        "billing_unit": "acre",
        "rate": Decimal("700.00"),
        "deposit": Decimal("0.00"),
        "service_interval_hours": 250,
        "needs_operator": True,
    },
    {
        "code": "small_tool",
        "name": "Small Tool",
        "billing_unit": "day",
        "rate": Decimal("300.00"),
        "deposit": Decimal("1000.00"),
        "service_interval_hours": None,
        "needs_operator": False,
    },
]

OPERATOR_SPECS: list[tuple[str, list[str], Decimal]] = [
    ("Mohan Yadav", ["tractor_rotavator", "seed_drill"], Decimal("600.00")),
    ("Suresh Verma", ["tractor_rotavator", "seed_drill"], Decimal("600.00")),
    ("Raju Chouhan", ["tractor_rotavator", "straw_reaper"], Decimal("650.00")),
    ("Dinesh Parmar", ["tractor_rotavator", "combine_harvester"], Decimal("800.00")),
    ("Vikram Solanki", ["combine_harvester", "straw_reaper"], Decimal("850.00")),
    ("Mahesh Patel", ["tractor_rotavator", "seed_drill", "straw_reaper"], Decimal("700.00")),
    ("Santosh Joshi", ["tractor_rotavator"], Decimal("550.00")),
    ("Kamlesh Thakur", ["seed_drill", "straw_reaper"], Decimal("600.00")),
    ("Gopal Sharma", ["tractor_rotavator", "combine_harvester"], Decimal("800.00")),
    ("Anil Malviya", ["tractor_rotavator", "seed_drill"], Decimal("600.00")),
]

FARMER_NAMES = [
    "Ramesh Patel", "Harish Choudhary", "Mukesh Verma", "Kailash Yadav", "Prakash Patidar",
    "Sunil Rathore", "Babulal Parmar", "Govind Solanki", "Naresh Joshi", "Jagdish Sharma",
    "Devendra Malviya", "Ashok Tiwari", "Omprakash Dubey", "Radheshyam Soni", "Manoj Kulkarni",
    "Pankaj Sisodia", "Deepak Mandloi", "Vijay Raghuwanshi", "Kishore Nagar", "Sanjay Rawat",
    "Bhagwan Das", "Lakshmi Narayan", "Shyam Sundar", "Hemant Agrawal", "Girish Panchal",
]

CROPS = ["soybean", "wheat", "gram", "garlic", "onion", "cotton"]


def round_money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def haversine_minutes(lat1: Decimal, lon1: Decimal, lat2: Decimal, lon2: Decimal) -> int:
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
    # Road distance heuristic at 30 km/h (minimum 10 min between distinct villages).
    return max(10, round((distance_km * 1.25 / 30.0) * 60))


def seed_villages(db: Session) -> list[Village]:
    existing = {v.name: v for v in db.scalars(select(Village)).all()}
    villages: list[Village] = []
    for name, lat, lon in VILLAGES_DATA:
        village = existing.get(name)
        if village is None:
            village = Village(name=name, latitude=lat, longitude=lon)
            db.add(village)
            db.flush()
        villages.append(village)

    existing_pairs = {
        (row.from_village_id, row.to_village_id)
        for row in db.scalars(select(VillageDistance)).all()
    }
    for i, origin in enumerate(villages):
        for j in range(i, len(villages)):
            dest = villages[j]
            minutes = (
                0
                if i == j
                else haversine_minutes(
                    origin.latitude, origin.longitude, dest.latitude, dest.longitude
                )
            )
            if (origin.id, dest.id) not in existing_pairs:
                db.add(
                    VillageDistance(
                        from_village_id=origin.id,
                        to_village_id=dest.id,
                        travel_minutes=minutes,
                    )
                )
            if i != j and (dest.id, origin.id) not in existing_pairs:
                db.add(
                    VillageDistance(
                        from_village_id=dest.id,
                        to_village_id=origin.id,
                        travel_minutes=minutes,
                    )
                )
    db.flush()
    return villages


def seed_group_rate(db: Session) -> GroupRate:
    group_rate = db.scalar(select(GroupRate).where(GroupRate.name == GROUP_RATE_NAME))
    if group_rate is None:
        group_rate = GroupRate(name=GROUP_RATE_NAME, discount_percent=GROUP_RATE_DISCOUNT)
        db.add(group_rate)
        db.flush()
    return group_rate


def seed_machine_types(db: Session) -> dict[str, MachineType]:
    result: dict[str, MachineType] = {}
    for spec in MACHINE_TYPES_DATA:
        code = str(spec["code"])
        mt = db.scalar(select(MachineType).where(MachineType.code == code))
        if mt is None:
            mt = MachineType(
                code=code,
                name=str(spec["name"]),
                billing_unit=str(spec["billing_unit"]),
                rate=spec["rate"],
                deposit=spec["deposit"],
                service_interval_hours=spec["service_interval_hours"],
                needs_operator=bool(spec["needs_operator"]),
            )
            db.add(mt)
            db.flush()
        result[code] = mt
    return result


def seed_machines(
    db: Session,
    machine_types: dict[str, MachineType],
    villages: list[Village],
) -> dict[str, list[Machine]]:
    counts = [
        ("tractor_rotavator", "Tractor + Rotavator", "TR", "MP09TR", 8),
        ("seed_drill", "Seed Drill", "SD", "MP09SD", 5),
        ("combine_harvester", "Combine Harvester", "CH", "MP09CH", 2),
        ("straw_reaper", "Straw Reaper", "SR", "MP09SR", 2),
        ("small_tool", "Small Tool", "ST", None, 12),
    ]
    existing = {
        (m.machine_type_id, m.name): m for m in db.scalars(select(Machine)).all()
    }
    by_code: dict[str, list[Machine]] = {}
    for code, label, prefix, reg_prefix, count in counts:
        mt = machine_types[code]
        machines: list[Machine] = []
        for idx in range(1, count + 1):
            name = f"{label} {prefix}-{idx:02d}"
            machine = existing.get((mt.id, name))
            if machine is None:
                reg = f"{reg_prefix}{100 + idx}" if reg_prefix else None
                village = villages[(idx - 1) % len(villages)]
                machine = Machine(
                    machine_type_id=mt.id,
                    name=name,
                    registration=reg,
                    status="available",
                    engine_hours=Decimal(str(50 + idx * 12)),
                    last_service_hours=Decimal(str(idx * 10)),
                    home_village_id=village.id,
                )
                db.add(machine)
                db.flush()
            machines.append(machine)
        by_code[code] = machines
    return by_code


def _get_or_create_user(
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


def seed_admin(db: Session) -> User:
    existing = db.scalar(select(User).where(User.phone == ADMIN_PHONE))
    if existing is not None:
        return existing
    admin_password = os.getenv("SEED_ADMIN_PASSWORD")
    if not admin_password:
        raise RuntimeError(
            "SEED_ADMIN_PASSWORD must be set in the environment or backend/.env "
            "to create the initial admin user (phone 9000000001)."
        )
    return _get_or_create_user(
        db,
        name="Dharti Admin",
        phone=ADMIN_PHONE,
        role="admin",
        password_hash=password_hasher.hash(admin_password),
    )


def seed_operators(
    db: Session,
    villages: list[Village],
    demo_password_hash: str,
) -> list[Operator]:
    operators: list[Operator] = []
    for idx, (name, skills, wage) in enumerate(OPERATOR_SPECS, start=1):
        phone = f"91000000{idx:02d}"
        user = _get_or_create_user(
            db,
            name=name,
            phone=phone,
            role="operator",
            password_hash=demo_password_hash,
        )
        operator = db.scalar(select(Operator).where(Operator.user_id == user.id))
        if operator is None:
            operator = Operator(
                user_id=user.id,
                home_village_id=villages[(idx - 1) % len(villages)].id,
                skills=skills,
                daily_wage=wage,
                is_available=True,
            )
            db.add(operator)
            db.flush()
        operators.append(operator)
    return operators


def seed_farmers_and_fields(
    db: Session,
    villages: list[Village],
    group_rate: GroupRate,
    demo_password_hash: str,
) -> list[Farmer]:
    farmers: list[Farmer] = []
    for idx, name in enumerate(FARMER_NAMES, start=1):
        phone = f"92000000{idx:02d}"
        user = _get_or_create_user(
            db,
            name=name,
            phone=phone,
            role="farmer",
            password_hash=demo_password_hash,
        )
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == user.id))
        if farmer is None:
            village = villages[(idx - 1) % len(villages)]
            farmer = Farmer(
                user_id=user.id,
                village_id=village.id,
                group_rate_id=group_rate.id if idx <= 8 else None,
                address_note=f"Near {village.name} main road",
            )
            db.add(farmer)
            db.flush()

        existing_fields = {
            f.name for f in db.scalars(select(Field).where(Field.farmer_id == farmer.id)).all()
        }
        field_count = ((idx - 1) % 3) + 1
        for f_idx in range(1, field_count + 1):
            field_name = f"Plot {f_idx}"
            if field_name not in existing_fields:
                area = Decimal(str(2 + ((idx + f_idx) % 6))) + Decimal("0.50")
                crop = CROPS[(idx + f_idx) % len(CROPS)]
                db.add(
                    Field(
                        farmer_id=farmer.id,
                        village_id=farmer.village_id,
                        name=field_name,
                        area_acres=area,
                        crop_type=crop,
                    )
                )
        db.flush()
        farmers.append(farmer)
    return farmers


def seed_historical_jobs(
    db: Session,
    *,
    admin: User,
    farmers: list[Farmer],
    machines_by_code: dict[str, list[Machine]],
    machine_types: dict[str, MachineType],
    operators: list[Operator],
    group_rate: GroupRate,
) -> None:
    base_time = datetime(2026, 11, 1, 3, 30, tzinfo=timezone.utc)
    # (farmer_idx, machine_code, machine_idx, operator_idx, day_offset, qty, payments_spec)
    scenarios: list[tuple[int, str, int, int, int, Decimal, list[tuple[Decimal, str]]]] = [
        (0, "tractor_rotavator", 0, 0, 0, Decimal("4.00"), [(Decimal("2000.00"), "upi")]),
        (1, "seed_drill", 0, 1, 2, Decimal("5.00"), [(Decimal("4275.00"), "cash")]),
        (2, "combine_harvester", 0, 3, 4, Decimal("3.50"), [(Decimal("3000.00"), "upi")]),
        (8, "straw_reaper", 0, 2, 6, Decimal("6.00"), [(Decimal("2000.00"), "cash")]),
        (9, "tractor_rotavator", 1, 5, 8, Decimal("3.50"), [(Decimal("3500.00"), "upi")]),
        (10, "seed_drill", 1, 7, 10, Decimal("4.00"), []),
    ]

    for s_idx, (f_idx, m_code, m_idx, op_idx, day_offset, qty, pay_specs) in enumerate(
        scenarios, start=1
    ):
        marker = f"SEED_HISTORICAL_JOB_{s_idx}"
        existing_booking = db.scalar(select(Booking).where(Booking.notes == marker))
        if existing_booking is not None:
            continue

        farmer = farmers[f_idx]
        field = db.scalar(select(Field).where(Field.farmer_id == farmer.id).limit(1))
        if field is None:
            continue
        mt = machine_types[m_code]
        machine = machines_by_code[m_code][m_idx]
        operator = operators[op_idx]

        start = base_time + timedelta(days=day_offset)
        duration_minutes = int(qty * 60) if mt.billing_unit == "hour" else 240
        end = start + timedelta(minutes=duration_minutes)

        booking = Booking(
            farmer_id=farmer.id,
            field_id=field.id,
            machine_type_id=mt.id,
            requested_start=start,
            estimated_duration_minutes=duration_minutes,
            estimated_quantity=qty,
            priority=2,
            status="completed",
            notes=marker,
        )
        db.add(booking)
        db.flush()

        allocation = Allocation(
            booking_id=booking.id,
            machine_id=machine.id,
            operator_id=operator.id,
            slot=TimestamptzRange(start, end, "[)"),
            travel_buffer_minutes=20,
            score=Decimal("85.00"),
            reason="Historical seeded allocation",
            status="active",
        )
        db.add(allocation)
        db.flush()

        is_hourly = mt.billing_unit == "hour"
        start_meter = Decimal("100.0") if is_hourly else None
        end_meter = (Decimal("100.0") + qty).quantize(Decimal("0.1")) if is_hourly else None
        job = Job(
            booking_id=booking.id,
            allocation_id=allocation.id,
            status="confirmed",
            started_at=start,
            completed_at=end,
            start_meter=start_meter,
            end_meter=end_meter,
            area_acres=None if is_hourly else qty,
            hours_worked=qty if is_hourly else None,
            farmer_confirmed_at=end + timedelta(hours=1),
            notes=marker,
        )
        db.add(job)
        db.flush()

        subtotal = round_money(qty * mt.rate)
        discount = (
            round_money(subtotal * group_rate.discount_percent / Decimal("100"))
            if farmer.group_rate_id == group_rate.id
            else Decimal("0.00")
        )
        total = round_money(subtotal - discount)

        paid_total = sum((amount for amount, _ in pay_specs), Decimal("0.00"))
        if paid_total <= Decimal("0.00"):
            inv_status = "unpaid"
        elif paid_total < total:
            inv_status = "partial"
        else:
            inv_status = "paid"

        invoice = Invoice(
            booking_id=booking.id,
            farmer_id=farmer.id,
            quantity=qty,
            unit=mt.billing_unit,
            rate=mt.rate,
            subtotal=subtotal,
            discount=discount,
            extra_charges=Decimal("0.00"),
            total=total,
            status=inv_status,
            issued_at=end + timedelta(hours=1),
        )
        db.add(invoice)
        db.flush()

        for p_idx, (amount, method) in enumerate(pay_specs, start=1):
            db.add(
                Payment(
                    invoice_id=invoice.id,
                    amount=round_money(amount),
                    method=method,
                    reference=f"SEED-{s_idx}-{p_idx}" if method == "upi" else None,
                    paid_at=end + timedelta(hours=2 + p_idx),
                    recorded_by=admin.id,
                )
            )
    db.flush()


def run_seed() -> None:
    demo_password = os.getenv("SEED_DEMO_PASSWORD") or secrets.token_urlsafe(24)
    demo_password_hash = password_hasher.hash(demo_password)

    with SessionLocal() as db:
        villages = seed_villages(db)
        group_rate = seed_group_rate(db)
        machine_types = seed_machine_types(db)
        machines_by_code = seed_machines(db, machine_types, villages)
        admin = seed_admin(db)
        operators = seed_operators(db, villages, demo_password_hash)
        farmers = seed_farmers_and_fields(db, villages, group_rate, demo_password_hash)
        seed_historical_jobs(
            db,
            admin=admin,
            farmers=farmers,
            machines_by_code=machines_by_code,
            machine_types=machine_types,
            operators=operators,
            group_rate=group_rate,
        )
        db.commit()
        print(
            "SEED_OK "
            f"villages={len(villages)} "
            f"machine_types={len(machine_types)} "
            f"machines={sum(len(v) for v in machines_by_code.values())} "
            f"operators={len(operators)} "
            f"farmers={len(farmers)}"
        )


if __name__ == "__main__":
    run_seed()
