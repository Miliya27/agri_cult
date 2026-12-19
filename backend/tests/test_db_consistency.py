from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import engine, get_db
from app.core.security import create_access_token, hash_password
from app.main import create_app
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
)
from app.services import job_service


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    with engine.connect() as conn:
        outer = conn.begin()
        session = Session(
            bind=conn,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        try:
            yield session
        finally:
            session.close()
            outer.rollback()


@pytest.fixture
def client(db_session: Session) -> Generator[TestClient, None, None]:
    test_app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    test_app.dependency_overrides[get_db] = _override_get_db
    with TestClient(test_app) as test_client:
        yield test_client


def _hdr(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user_id=user.id, role=user.role)}"}


def test_full_scenario_database_invariants(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(job_service, "UPLOADS_DIR", tmp_path)
    settings = job_service.get_settings()
    monkeypatch.setattr(settings, "supabase_url", "")
    monkeypatch.setattr(settings, "supabase_service_key", "")

    v = Village(name="__cons_v__", latitude=Decimal("22.71"), longitude=Decimal("75.85"))
    gr = GroupRate(name="__cons_gr__", discount_percent=Decimal("5.00"))
    mt = MachineType(
        code="__cons_tr__",
        name="Consistency Tractor",
        billing_unit="hour",
        rate=Decimal("1000.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    admin = User(name="Cons Admin", phone="9770000001", password_hash=hash_password("x"), role="admin")
    op_u = User(name="Cons Op", phone="9770000002", password_hash=hash_password("x"), role="operator")
    f_u = User(name="Cons Farmer", phone="9770000003", password_hash=hash_password("x"), role="farmer")
    db_session.add_all([v, gr, mt, admin, op_u, f_u])
    db_session.flush()

    farmer = Farmer(user_id=f_u.id, village_id=v.id, group_rate_id=gr.id)
    operator = Operator(
        user_id=op_u.id,
        home_village_id=v.id,
        skills=[mt.code],
        daily_wage=Decimal("600.00"),
    )
    machine = Machine(
        machine_type_id=mt.id,
        name="Cons Tractor 1",
        status="available",
        home_village_id=v.id,
    )
    db_session.add_all([farmer, operator, machine])
    db_session.flush()

    field = Field(farmer_id=farmer.id, village_id=v.id, name="Cons Plot", area_acres=Decimal("3.00"))
    db_session.add(field)
    db_session.flush()

    start = datetime(2027, 9, 1, 3, 30, tzinfo=timezone.utc)
    b_res = client.post(
        "/api/v1/bookings",
        json={
            "field_id": field.id,
            "machine_type_id": mt.id,
            "requested_start": start.isoformat(),
            "estimated_quantity": "3.00",
        },
        headers=_hdr(f_u),
    )
    assert b_res.status_code == 201
    booking_id = b_res.json()["id"]

    # Confirm allocation -> start -> complete -> confirm -> partial + final payment
    c_res = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": booking_id,
            "machine_id": machine.id,
            "operator_id": operator.id,
            "slot_start": start.isoformat(),
            "slot_end": (start + timedelta(hours=3)).isoformat(),
        },
        headers=_hdr(admin),
    )
    assert c_res.status_code == 201
    job_id = c_res.json()["job_id"]

    assert client.post(
        f"/api/v1/jobs/{job_id}/start",
        json={"start_meter": "100.0"},
        headers=_hdr(op_u),
    ).status_code == 200

    assert client.post(
        f"/api/v1/jobs/{job_id}/complete",
        data={"end_meter": "103.5", "diesel_litres": "12.0"},
        files={"photo": ("done.jpg", b"jpegdata", "image/jpeg")},
        headers=_hdr(op_u),
    ).status_code == 200

    assert client.post(f"/api/v1/jobs/{job_id}/confirm", headers=_hdr(f_u)).status_code == 200

    inv = db_session.scalar(select(Invoice).where(Invoice.booking_id == booking_id))
    assert inv is not None
    # 3.50 * 1000.00 = 3500.00, 5% discount = 175.00 -> total 3325.00
    assert client.post(
        f"/api/v1/invoices/{inv.id}/payments",
        json={"amount": "1500.00", "method": "cash"},
        headers=_hdr(admin),
    ).status_code == 201
    assert client.post(
        f"/api/v1/invoices/{inv.id}/payments",
        json={"amount": "1825.00", "method": "upi", "reference": "CONS1"},
        headers=_hdr(admin),
    ).status_code == 201

    db_session.expire_all()

    # Invariant 1 & 2: Every invoice total == subtotal - discount + extra_charges, and sum(payments) <= total
    for invoice in db_session.scalars(select(Invoice)).all():
        assert invoice.total == invoice.subtotal - invoice.discount + invoice.extra_charges
        paid_sum = sum((p.amount for p in invoice.payments), Decimal("0.00"))
        assert paid_sum <= invoice.total
        if paid_sum == Decimal("0.00"):
            assert invoice.status == "unpaid"
        elif paid_sum < invoice.total:
            assert invoice.status == "partial"
        else:
            assert invoice.status == "paid"

    # Invariant 3: No two active allocations overlap per machine or operator
    active_allocs = db_session.scalars(
        select(Allocation).where(Allocation.status == "active")
    ).all()
    by_machine: dict[int, list[Allocation]] = {}
    by_operator: dict[int, list[Allocation]] = {}
    for alloc in active_allocs:
        by_machine.setdefault(alloc.machine_id, []).append(alloc)
        if alloc.operator_id is not None:
            by_operator.setdefault(alloc.operator_id, []).append(alloc)

    for group in list(by_machine.values()) + list(by_operator.values()):
        sorted_group = sorted(group, key=lambda a: a.slot.lower)
        for prev, curr in zip(sorted_group, sorted_group[1:], strict=False):
            assert prev.slot.upper <= curr.slot.lower

    # Invariant 4: Every completed/confirmed job with meters has end_meter >= start_meter
    for job in db_session.scalars(select(Job)).all():
        if job.status in {"completed", "confirmed"} and (
            job.start_meter is not None or job.end_meter is not None
        ):
            assert job.start_meter is not None and job.end_meter is not None
            assert job.end_meter >= job.start_meter

    # Invariant 5: Every booking status is consistent with its job and invoice state
    for booking in db_session.scalars(select(Booking)).all():
        if booking.status == "allocated":
            assert booking.job is not None and booking.job.status == "assigned"
        elif booking.status == "in_progress":
            assert booking.job is not None and booking.job.status == "in_progress"
        elif booking.status == "completed":
            assert booking.job is not None and booking.job.status in {"completed", "confirmed"}
        elif booking.status == "billed":
            assert booking.invoice is not None and booking.invoice.status in {"unpaid", "partial"}
        elif booking.status == "closed":
            assert booking.invoice is not None and booking.invoice.status == "paid"
