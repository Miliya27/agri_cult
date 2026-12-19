from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from psycopg.types.range import TimestamptzRange
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import engine
from app.models import Allocation, Booking, Farmer, Field, Machine, MachineType, User, Village


def test_overlapping_active_machine_allocations_raise_integrity_error() -> None:
    start = datetime(2027, 1, 10, 4, 0, tzinfo=timezone.utc)
    slot_a = TimestamptzRange(start, start + timedelta(hours=3), "[)")
    slot_b = TimestamptzRange(
        start + timedelta(hours=1), start + timedelta(hours=4), "[)"
    )

    with engine.connect() as conn:
        outer = conn.begin()
        try:
            with Session(bind=conn) as db:
                village = Village(
                    name="__test_overlap_village__",
                    latitude=Decimal("22.719600"),
                    longitude=Decimal("75.857700"),
                )
                user = User(
                    name="Overlap Test Farmer",
                    phone="9999999991",
                    password_hash="not-a-real-hash",
                    role="farmer",
                )
                mt = MachineType(
                    code="__test_overlap_mt__",
                    name="Test Machine Type",
                    billing_unit="hour",
                    rate=Decimal("1000.00"),
                    deposit=Decimal("0.00"),
                    needs_operator=False,
                )
                db.add_all([village, user, mt])
                db.flush()

                farmer = Farmer(user_id=user.id, village_id=village.id)
                machine = Machine(
                    machine_type_id=mt.id,
                    name="Test Tractor",
                    home_village_id=village.id,
                )
                db.add_all([farmer, machine])
                db.flush()

                field = Field(
                    farmer_id=farmer.id,
                    village_id=village.id,
                    name="Test Plot",
                    area_acres=Decimal("2.00"),
                )
                db.add(field)
                db.flush()

                booking_a = Booking(
                    farmer_id=farmer.id,
                    field_id=field.id,
                    machine_type_id=mt.id,
                    requested_start=start,
                    estimated_quantity=Decimal("3.00"),
                )
                booking_b = Booking(
                    farmer_id=farmer.id,
                    field_id=field.id,
                    machine_type_id=mt.id,
                    requested_start=start + timedelta(hours=1),
                    estimated_quantity=Decimal("3.00"),
                )
                db.add_all([booking_a, booking_b])
                db.flush()

                db.add(
                    Allocation(
                        booking_id=booking_a.id,
                        machine_id=machine.id,
                        operator_id=None,
                        slot=slot_a,
                        status="active",
                    )
                )
                db.flush()

                with pytest.raises(IntegrityError) as exc_info:
                    with db.begin_nested():
                        db.add(
                            Allocation(
                                booking_id=booking_b.id,
                                machine_id=machine.id,
                                operator_id=None,
                                slot=slot_b,
                                status="active",
                            )
                        )
                        db.flush()

                assert "no_machine_overlap" in str(exc_info.value.orig)
        finally:
            outer.rollback()
