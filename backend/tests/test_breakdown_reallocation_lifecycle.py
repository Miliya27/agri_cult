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
    Job,
    Machine,
    MachineType,
    Operator,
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


@pytest.fixture
def lifecycle_seed(db_session: Session) -> dict[str, object]:
    v = Village(name="__e11_v__", latitude=Decimal("22.71"), longitude=Decimal("75.85"))
    mt = MachineType(
        code="__e11_tr__",
        name="E1.1 Tractor",
        billing_unit="hour",
        rate=Decimal("1000.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    admin = User(name="E11 Admin", phone="9760000001", password_hash=hash_password("x"), role="admin")
    op1_u = User(name="E11 Op1", phone="9760000002", password_hash=hash_password("x"), role="operator")
    op2_u = User(name="E11 Op2", phone="9760000003", password_hash=hash_password("x"), role="operator")
    f_u = User(name="E11 Farmer", phone="9760000004", password_hash=hash_password("x"), role="farmer")
    db_session.add_all([v, mt, admin, op1_u, op2_u, f_u])
    db_session.flush()

    farmer = Farmer(user_id=f_u.id, village_id=v.id)
    op1 = Operator(
        user_id=op1_u.id,
        home_village_id=v.id,
        skills=[mt.code],
        daily_wage=Decimal("600.00"),
    )
    op2 = Operator(
        user_id=op2_u.id,
        home_village_id=v.id,
        skills=[mt.code],
        daily_wage=Decimal("600.00"),
    )
    m1 = Machine(machine_type_id=mt.id, name="E11 Tractor 1", status="available", home_village_id=v.id)
    m2 = Machine(machine_type_id=mt.id, name="E11 Tractor 2", status="available", home_village_id=v.id)
    db_session.add_all([farmer, op1, op2, m1, m2])
    db_session.flush()

    field = Field(farmer_id=farmer.id, village_id=v.id, name="E11 Field", area_acres=Decimal("3.00"))
    db_session.add(field)
    db_session.flush()

    future_start = datetime.now(timezone.utc) + timedelta(days=3)
    booking = Booking(
        farmer_id=farmer.id,
        field_id=field.id,
        machine_type_id=mt.id,
        requested_start=future_start,
        estimated_duration_minutes=180,
        estimated_quantity=Decimal("3.00"),
        status="requested",
    )
    booking2 = Booking(
        farmer_id=farmer.id,
        field_id=field.id,
        machine_type_id=mt.id,
        requested_start=future_start,
        estimated_duration_minutes=180,
        estimated_quantity=Decimal("3.00"),
        status="requested",
    )
    db_session.add_all([booking, booking2])
    db_session.flush()

    return {
        "admin": admin,
        "op1_u": op1_u,
        "op2_u": op2_u,
        "f_u": f_u,
        "op1": op1,
        "op2": op2,
        "m1": m1,
        "m2": m2,
        "booking": booking,
        "booking2": booking2,
        "start": future_start,
    }


def test_breakdown_stale_job_protection_and_reallocation(
    client: TestClient,
    db_session: Session,
    lifecycle_seed: dict[str, object],
) -> None:
    admin = lifecycle_seed["admin"]
    op1_u = lifecycle_seed["op1_u"]
    op2_u = lifecycle_seed["op2_u"]
    op1 = lifecycle_seed["op1"]
    op2 = lifecycle_seed["op2"]
    m1 = lifecycle_seed["m1"]
    m2 = lifecycle_seed["m2"]
    booking = lifecycle_seed["booking"]
    start = lifecycle_seed["start"]
    assert (
        isinstance(admin, User)
        and isinstance(op1_u, User)
        and isinstance(op2_u, User)
        and isinstance(op1, Operator)
        and isinstance(op2, Operator)
        and isinstance(m1, Machine)
        and isinstance(m2, Machine)
        and isinstance(booking, Booking)
        and isinstance(start, datetime)
    )
    end = start + timedelta(hours=3)

    # 1. Initial allocation creates exactly one job.
    c1 = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": booking.id,
            "machine_id": m1.id,
            "operator_id": op1.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert c1.status_code == 201
    alloc1_id = c1.json()["id"]
    job_id = c1.json()["job_id"]
    jobs_for_booking = db_session.scalars(select(Job).where(Job.booking_id == booking.id)).all()
    assert len(jobs_for_booking) == 1

    # 2. Machine breakdown releases allocation and returns booking to requested.
    bd = client.post(
        "/api/v1/maintenance/breakdown",
        json={"machine_id": m1.id, "description": "Engine stall"},
        headers=_hdr(op1_u),
    )
    assert bd.status_code == 201
    assert any(a["booking_id"] == booking.id for a in bd.json()["affected_bookings"])
    db_session.refresh(booking)
    assert booking.status == "requested"
    alloc1 = db_session.get(Allocation, alloc1_id)
    assert alloc1 is not None and alloc1.status == "released"

    # 3. Stale job is hidden from operator GET /jobs and rejected on GET /jobs/{id}.
    op1_jobs = client.get("/api/v1/jobs", headers=_hdr(op1_u)).json()["items"]
    assert all(item["id"] != job_id for item in op1_jobs)
    stale_detail = client.get(f"/api/v1/jobs/{job_id}", headers=_hdr(op1_u))
    assert stale_detail.status_code == 409
    assert stale_detail.json()["code"] == "ALLOCATION_NOT_ACTIVE"

    # 4. Starting, completing, or logging fuel on stale job is rejected with 409 ALLOCATION_NOT_ACTIVE.
    start_stale = client.post(
        f"/api/v1/jobs/{job_id}/start",
        json={"start_meter": "100.0"},
        headers=_hdr(op1_u),
    )
    assert start_stale.status_code == 409
    assert start_stale.json()["code"] == "ALLOCATION_NOT_ACTIVE"

    fuel_stale = client.post(
        f"/api/v1/jobs/{job_id}/fuel",
        json={"litres": "10.00"},
        headers=_hdr(op1_u),
    )
    assert fuel_stale.status_code == 409
    assert fuel_stale.json()["code"] == "ALLOCATION_NOT_ACTIVE"

    comp_stale = client.post(
        f"/api/v1/jobs/{job_id}/complete",
        data={"end_meter": "103.0"},
        files={"photo": ("done.jpg", b"jpeg", "image/jpeg")},
        headers=_hdr(op1_u),
    )
    assert comp_stale.status_code == 409
    assert comp_stale.json()["code"] == "ALLOCATION_NOT_ACTIVE"

    # 5. Replacement allocation succeeds, reuses existing job without duplicates, keeps old allocation.
    c2 = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": booking.id,
            "machine_id": m2.id,
            "operator_id": op2.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert c2.status_code == 201
    alloc2_id = c2.json()["id"]
    assert alloc2_id != alloc1_id
    assert c2.json()["job_id"] == job_id

    jobs_after = db_session.scalars(select(Job).where(Job.booking_id == booking.id)).all()
    assert len(jobs_after) == 1
    assert jobs_after[0].allocation_id == alloc2_id
    assert jobs_after[0].status == "assigned"

    allocs_after = db_session.scalars(
        select(Allocation).where(Allocation.booking_id == booking.id)
    ).all()
    assert len(allocs_after) == 2

    # 6. Previously assigned operator (op1) cannot mutate the reassigned job; new operator (op2) can.
    assert (
        client.post(
            f"/api/v1/jobs/{job_id}/start",
            json={"start_meter": "200.0"},
            headers=_hdr(op1_u),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/jobs/{job_id}/start",
            json={"start_meter": "200.0"},
            headers=_hdr(op2_u),
        ).status_code
        == 200
    )


def test_manual_release_reallocation_and_scheduling_conflicts(
    client: TestClient,
    db_session: Session,
    lifecycle_seed: dict[str, object],
) -> None:
    admin = lifecycle_seed["admin"]
    op1 = lifecycle_seed["op1"]
    op2 = lifecycle_seed["op2"]
    m1 = lifecycle_seed["m1"]
    m2 = lifecycle_seed["m2"]
    booking = lifecycle_seed["booking"]
    booking2 = lifecycle_seed["booking2"]
    start = lifecycle_seed["start"]
    assert (
        isinstance(admin, User)
        and isinstance(op1, Operator)
        and isinstance(op2, Operator)
        and isinstance(m1, Machine)
        and isinstance(m2, Machine)
        and isinstance(booking, Booking)
        and isinstance(booking2, Booking)
        and isinstance(start, datetime)
    )
    end = start + timedelta(hours=3)

    # Confirm initial allocation for booking
    c1 = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": booking.id,
            "machine_id": m1.id,
            "operator_id": op1.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert c1.status_code == 201
    alloc1_id = c1.json()["id"]
    job_id = c1.json()["job_id"]

    # Manual release -> booking returns to requested
    rel = client.post(f"/api/v1/allocation/{alloc1_id}/release", headers=_hdr(admin))
    assert rel.status_code == 200
    assert rel.json()["booking_status"] == "requested"

    # Reallocation succeeds and reuses job_id
    c2 = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": booking.id,
            "machine_id": m1.id,
            "operator_id": op1.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert c2.status_code == 201
    assert c2.json()["job_id"] == job_id

    # Genuine machine scheduling conflict on m1 -> 409 SLOT_CONFLICT
    m_conflict = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": booking2.id,
            "machine_id": m1.id,
            "operator_id": op2.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert m_conflict.status_code == 409
    assert m_conflict.json()["code"] == "SLOT_CONFLICT"

    # Genuine operator scheduling conflict on op1 with free m2 -> 409 SLOT_CONFLICT
    o_conflict = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": booking2.id,
            "machine_id": m2.id,
            "operator_id": op1.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert o_conflict.status_code == 409
    assert o_conflict.json()["code"] == "SLOT_CONFLICT"


def test_completed_or_confirmed_job_cannot_be_silently_overwritten_and_history_preserved(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    lifecycle_seed: dict[str, object],
) -> None:
    monkeypatch.setattr(job_service, "UPLOADS_DIR", tmp_path)
    settings = job_service.get_settings()
    monkeypatch.setattr(settings, "supabase_url", "")
    monkeypatch.setattr(settings, "supabase_service_key", "")

    admin = lifecycle_seed["admin"]
    op1_u = lifecycle_seed["op1_u"]
    op1 = lifecycle_seed["op1"]
    m1 = lifecycle_seed["m1"]
    m2 = lifecycle_seed["m2"]
    booking = lifecycle_seed["booking"]
    start = lifecycle_seed["start"]
    assert (
        isinstance(admin, User)
        and isinstance(op1_u, User)
        and isinstance(op1, Operator)
        and isinstance(m1, Machine)
        and isinstance(m2, Machine)
        and isinstance(booking, Booking)
        and isinstance(start, datetime)
    )
    end = start + timedelta(hours=3)

    c1 = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": booking.id,
            "machine_id": m1.id,
            "operator_id": op1.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert c1.status_code == 201
    alloc1_id = c1.json()["id"]
    job_id = c1.json()["job_id"]

    # Execute and complete job
    assert client.post(
        f"/api/v1/jobs/{job_id}/start",
        json={"start_meter": "100.0"},
        headers=_hdr(op1_u),
    ).status_code == 200
    assert client.post(
        f"/api/v1/jobs/{job_id}/complete",
        data={"end_meter": "103.0"},
        files={"photo": ("done.jpg", b"jpeg", "image/jpeg")},
        headers=_hdr(op1_u),
    ).status_code == 200

    # Completed job history remains visible to operator even if allocation is released
    alloc1 = db_session.get(Allocation, alloc1_id)
    assert alloc1 is not None
    alloc1.status = "released"
    booking.status = "requested"
    db_session.flush()

    op1_jobs = client.get("/api/v1/jobs", headers=_hdr(op1_u)).json()["items"]
    assert any(item["id"] == job_id and item["status"] == "completed" for item in op1_jobs)
    assert client.get(f"/api/v1/jobs/{job_id}", headers=_hdr(op1_u)).status_code == 200

    # Attempting to reallocate over a completed job is rejected with 409 JOB_ALREADY_EXECUTED
    re_res = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": booking.id,
            "machine_id": m2.id,
            "operator_id": op1.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert re_res.status_code == 409
    assert re_res.json()["code"] == "JOB_ALREADY_EXECUTED"
