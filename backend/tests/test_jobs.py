from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from psycopg.types.range import TimestamptzRange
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


def _auth_header(user: User) -> dict[str, str]:
    token = create_access_token(user_id=user.id, role=user.role)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def job_seed(db_session: Session) -> dict[str, object]:
    v = Village(
        name="__test_job_v1__",
        latitude=Decimal("22.719600"),
        longitude=Decimal("75.857700"),
    )
    mt = MachineType(
        code="__test_job_tractor__",
        name="Tractor + Rotavator",
        billing_unit="hour",
        rate=Decimal("1000.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    admin = User(
        name="Job Admin",
        phone="9820000001",
        password_hash=hash_password("Passw0rd!"),
        role="admin",
    )
    op1_user = User(
        name="Op 1",
        phone="9820000002",
        password_hash=hash_password("Passw0rd!"),
        role="operator",
    )
    op2_user = User(
        name="Op 2",
        phone="9820000003",
        password_hash=hash_password("Passw0rd!"),
        role="operator",
    )
    f1_user = User(
        name="Job Farmer 1",
        phone="9820000004",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    f2_user = User(
        name="Job Farmer 2",
        phone="9820000005",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    db_session.add_all([v, mt, admin, op1_user, op2_user, f1_user, f2_user])
    db_session.flush()

    farmer1 = Farmer(user_id=f1_user.id, village_id=v.id)
    farmer2 = Farmer(user_id=f2_user.id, village_id=v.id)
    op1 = Operator(
        user_id=op1_user.id,
        home_village_id=v.id,
        skills=[mt.code],
        daily_wage=Decimal("600.00"),
    )
    op2 = Operator(
        user_id=op2_user.id,
        home_village_id=v.id,
        skills=[mt.code],
        daily_wage=Decimal("600.00"),
    )
    machine = Machine(
        machine_type_id=mt.id,
        name="Job Tractor 1",
        status="available",
        engine_hours=Decimal("100.0"),
        home_village_id=v.id,
    )
    db_session.add_all([farmer1, farmer2, op1, op2, machine])
    db_session.flush()

    field1 = Field(
        farmer_id=farmer1.id,
        village_id=v.id,
        name="Job Field 1",
        area_acres=Decimal("4.50"),
    )
    db_session.add(field1)
    db_session.flush()

    start = datetime(2027, 6, 1, 3, 30, tzinfo=timezone.utc)
    booking = Booking(
        farmer_id=farmer1.id,
        field_id=field1.id,
        machine_type_id=mt.id,
        requested_start=start,
        estimated_duration_minutes=210,
        estimated_quantity=Decimal("3.50"),
        status="allocated",
    )
    db_session.add(booking)
    db_session.flush()

    alloc = Allocation(
        booking_id=booking.id,
        machine_id=machine.id,
        operator_id=op1.id,
        slot=TimestamptzRange(start, start + timedelta(hours=3, minutes=30), "[)"),
        status="active",
    )
    db_session.add(alloc)
    db_session.flush()

    job = Job(booking_id=booking.id, allocation_id=alloc.id, status="assigned")
    db_session.add(job)
    db_session.flush()

    return {
        "admin": admin,
        "op1_user": op1_user,
        "op2_user": op2_user,
        "f1_user": f1_user,
        "f2_user": f2_user,
        "machine": machine,
        "booking": booking,
        "job": job,
    }


def test_job_permissions_and_listing(
    client: TestClient,
    job_seed: dict[str, object],
) -> None:
    admin = job_seed["admin"]
    op1_user = job_seed["op1_user"]
    op2_user = job_seed["op2_user"]
    f1_user = job_seed["f1_user"]
    f2_user = job_seed["f2_user"]
    job = job_seed["job"]
    assert (
        isinstance(admin, User)
        and isinstance(op1_user, User)
        and isinstance(op2_user, User)
        and isinstance(f1_user, User)
        and isinstance(f2_user, User)
        and isinstance(job, Job)
    )

    # Assigned operator & booking farmer & admin can read; other operator & farmer get 403
    assert [j["id"] for j in client.get("/api/v1/jobs", headers=_auth_header(op1_user)).json()["items"]] == [job.id]
    assert client.get("/api/v1/jobs", headers=_auth_header(op2_user)).json()["items"] == []
    assert [j["id"] for j in client.get("/api/v1/jobs", headers=_auth_header(f1_user)).json()["items"]] == [job.id]
    assert client.get("/api/v1/jobs", headers=_auth_header(f2_user)).json()["items"] == []
    assert any(j["id"] == job.id for j in client.get("/api/v1/jobs", headers=_auth_header(admin)).json()["items"])

    assert client.get(f"/api/v1/jobs/{job.id}", headers=_auth_header(op1_user)).status_code == 200
    assert client.get(f"/api/v1/jobs/{job.id}", headers=_auth_header(op2_user)).status_code == 403
    assert client.get(f"/api/v1/jobs/{job.id}", headers=_auth_header(f2_user)).status_code == 403

    # Another operator cannot start, complete, or log fuel on op1's job
    assert (
        client.post(
            f"/api/v1/jobs/{job.id}/start",
            json={"start_meter": "1250.5"},
            headers=_auth_header(op2_user),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/jobs/{job.id}/fuel",
            json={"litres": "10.00"},
            headers=_auth_header(op2_user),
        ).status_code
        == 403
    )


def test_job_execution_lifecycle_uploads_and_validations(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    job_seed: dict[str, object],
) -> None:
    op1_user = job_seed["op1_user"]
    f1_user = job_seed["f1_user"]
    f2_user = job_seed["f2_user"]
    machine = job_seed["machine"]
    booking = job_seed["booking"]
    job = job_seed["job"]
    assert (
        isinstance(op1_user, User)
        and isinstance(f1_user, User)
        and isinstance(f2_user, User)
        and isinstance(machine, Machine)
        and isinstance(booking, Booking)
        and isinstance(job, Job)
    )

    # Use temp dir for local uploads and force local fallback by clearing supabase creds
    monkeypatch.setattr(job_service, "UPLOADS_DIR", tmp_path)
    settings = job_service.get_settings()
    monkeypatch.setattr(settings, "supabase_url", "")
    monkeypatch.setattr(settings, "supabase_service_key", "")

    # Cannot complete before starting -> 409 JOB_NOT_IN_PROGRESS
    early_complete = client.post(
        f"/api/v1/jobs/{job.id}/complete",
        data={"end_meter": "1254.0"},
        files={"photo": ("done.jpg", b"fakejpeg", "image/jpeg")},
        headers=_auth_header(op1_user),
    )
    assert early_complete.status_code == 409
    assert early_complete.json()["code"] == "JOB_NOT_IN_PROGRESS"

    # Start job
    start_res = client.post(
        f"/api/v1/jobs/{job.id}/start",
        json={"start_meter": "1250.5"},
        headers=_auth_header(op1_user),
    )
    assert start_res.status_code == 200
    assert start_res.json()["status"] == "in_progress"
    assert start_res.json()["start_meter"] == "1250.5"
    db_session.refresh(booking)
    assert booking.status == "in_progress"

    # Starting again -> 409
    assert (
        client.post(
            f"/api/v1/jobs/{job.id}/start",
            json={"start_meter": "1250.5"},
            headers=_auth_header(op1_user),
        ).status_code
        == 409
    )

    # Decreasing meter -> 422 METER_DECREASING
    dec_res = client.post(
        f"/api/v1/jobs/{job.id}/complete",
        data={"end_meter": "1250.0", "area_acres": "4.4"},
        files={"photo": ("done.jpg", b"fakejpeg", "image/jpeg")},
        headers=_auth_header(op1_user),
    )
    assert dec_res.status_code == 422
    assert dec_res.json()["code"] == "METER_DECREASING"

    # Non-positive area -> 422 INVALID_AREA
    bad_area = client.post(
        f"/api/v1/jobs/{job.id}/complete",
        data={"end_meter": "1254.0", "area_acres": "0"},
        files={"photo": ("done.jpg", b"fakejpeg", "image/jpeg")},
        headers=_auth_header(op1_user),
    )
    assert bad_area.status_code == 422
    assert bad_area.json()["code"] == "INVALID_AREA"

    # Non-image file -> 400 INVALID_FILE_TYPE
    bad_type = client.post(
        f"/api/v1/jobs/{job.id}/complete",
        data={"end_meter": "1254.0", "area_acres": "4.4"},
        files={"photo": ("notes.txt", b"hello", "text/plain")},
        headers=_auth_header(op1_user),
    )
    assert bad_type.status_code == 400
    assert bad_type.json()["code"] == "INVALID_FILE_TYPE"

    # Oversized image (>5 MB) -> 413 FILE_TOO_LARGE
    too_big = client.post(
        f"/api/v1/jobs/{job.id}/complete",
        data={"end_meter": "1254.0", "area_acres": "4.4"},
        files={"photo": ("big.jpg", b"x" * (5 * 1024 * 1024 + 1), "image/jpeg")},
        headers=_auth_header(op1_user),
    )
    assert too_big.status_code == 413
    assert too_big.json()["code"] == "FILE_TOO_LARGE"

    # Extra fuel entry
    fuel_res = client.post(
        f"/api/v1/jobs/{job.id}/fuel",
        json={"litres": "12.50", "cost": "1150.00"},
        headers=_auth_header(op1_user),
    )
    assert fuel_res.status_code == 201
    assert fuel_res.json()["litres"] == "12.50"

    # Valid complete
    comp_res = client.post(
        f"/api/v1/jobs/{job.id}/complete",
        data={"end_meter": "1254.0", "area_acres": "4.4", "diesel_litres": "18.5"},
        files={"photo": ("done.png", b"fakepngbytes", "image/png")},
        headers=_auth_header(op1_user),
    )
    assert comp_res.status_code == 200
    comp_body = comp_res.json()
    assert comp_body["status"] == "completed"
    assert comp_body["hours_worked"] == "3.50"
    assert len(comp_body["photos"]) == 1
    assert comp_body["photos"][0]["kind"] == "completion"
    assert comp_body["photos"][0]["url"].startswith(f"/uploads/jobs/{job.id}/")
    assert len(comp_body["fuel_logs"]) == 2

    db_session.refresh(machine)
    assert machine.engine_hours == Decimal("103.5")
    db_session.refresh(booking)
    assert booking.status == "completed"

    # Confirm: other farmer gets 403; booking farmer succeeds and triggers hook
    assert (
        client.post(f"/api/v1/jobs/{job.id}/confirm", headers=_auth_header(f2_user)).status_code
        == 403
    )

    hook_calls: list[int] = []
    monkeypatch.setattr(
        job_service,
        "generate_invoice_for_confirmed_job",
        lambda _db, j, _actor: hook_calls.append(j.id),
    )

    conf_res = client.post(f"/api/v1/jobs/{job.id}/confirm", headers=_auth_header(f1_user))
    assert conf_res.status_code == 200
    assert conf_res.json()["status"] == "confirmed"
    assert conf_res.json()["farmer_confirmed_at"] is not None
    assert hook_calls == [job.id]
