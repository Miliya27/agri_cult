from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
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
    Job,
    Machine,
    MachineType,
    Operator,
    User,
    Village,
)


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


def test_public_villages_and_validation_error_shape(client: TestClient) -> None:
    res_villages = client.get("/api/v1/villages")
    assert res_villages.status_code == 200
    assert "items" in res_villages.json()

    # Missing phone on /auth/login triggers RequestValidationError handler
    res_422 = client.post("/api/v1/auth/login", json={"password": "Passw0rd!"})
    assert res_422.status_code == 422
    body = res_422.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert isinstance(body["detail"], str) and "phone" in body["detail"]
    assert isinstance(body["errors"], list) and len(body["errors"]) >= 1
    assert {"field", "message"}.issubset(body["errors"][0].keys())


def test_joined_display_fields_operator_detail_and_read_only_suggest_explain(
    client: TestClient,
    db_session: Session,
) -> None:
    v = Village(name="__fix1_v__", latitude=Decimal("22.71"), longitude=Decimal("75.85"))
    gr = GroupRate(name="__fix1_gr__", discount_percent=Decimal("5.00"))
    mt = MachineType(
        code="__fix1_tr__",
        name="Fix1 Tractor",
        billing_unit="hour",
        rate=Decimal("1000.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
        is_assumed_rate=False,
    )
    admin = User(name="Fix1 Admin", phone="9750000001", password_hash=hash_password("x"), role="admin")
    op_u = User(name="Fix1 Op", phone="9750000002", password_hash=hash_password("x"), role="operator")
    f1_u = User(name="Fix1 Farmer 1", phone="9750000003", password_hash=hash_password("x"), role="farmer")
    f2_u = User(name="Fix1 Farmer 2", phone="9750000004", password_hash=hash_password("x"), role="farmer")
    db_session.add_all([v, gr, mt, admin, op_u, f1_u, f2_u])
    db_session.flush()

    farmer1 = Farmer(user_id=f1_u.id, village_id=v.id, group_rate_id=gr.id)
    farmer2 = Farmer(user_id=f2_u.id, village_id=v.id, group_rate_id=None)
    operator = Operator(
        user_id=op_u.id,
        home_village_id=v.id,
        skills=[mt.code],
        daily_wage=Decimal("600.00"),
    )
    machine = Machine(machine_type_id=mt.id, name="Fix1 M1", status="available", home_village_id=v.id)
    db_session.add_all([farmer1, farmer2, operator, machine])
    db_session.flush()

    field = Field(farmer_id=farmer1.id, village_id=v.id, name="Fix1 Plot", area_acres=Decimal("3.00"))
    db_session.add(field)
    db_session.flush()

    # 1. Machine types include is_assumed_rate (true only for straw_reaper)
    mts = client.get("/api/v1/machine-types?limit=50", headers=_hdr(admin)).json()["items"]
    by_code = {m["code"]: m for m in mts}
    assert by_code["__fix1_tr__"]["is_assumed_rate"] is False
    if "straw_reaper" in by_code:
        assert by_code["straw_reaper"]["is_assumed_rate"] is True

    # 2. Farmer detail includes village_name and group_rate_name (null if none)
    f1_detail = client.get(f"/api/v1/farmers/{farmer1.id}", headers=_hdr(admin)).json()
    assert f1_detail["village_name"] == "__fix1_v__"
    assert f1_detail["group_rate_name"] == "__fix1_gr__"

    f2_detail = client.get(f"/api/v1/farmers/{farmer2.id}", headers=_hdr(admin)).json()
    assert f2_detail["village_name"] == "__fix1_v__"
    assert f2_detail["group_rate_name"] is None

    # 3. GET /operators/{id}
    op_res = client.get(f"/api/v1/operators/{operator.id}", headers=_hdr(admin))
    assert op_res.status_code == 200
    assert op_res.json()["name"] == "Fix1 Op"
    assert op_res.json()["phone"] == "9750000002"
    op_404 = client.get("/api/v1/operators/9999999", headers=_hdr(admin))
    assert op_404.status_code == 404
    assert op_404.json()["code"] == "OPERATOR_NOT_FOUND"

    # 4. Create booking & check suggest is read-only (no allocations/jobs rows created)
    start = datetime.now(timezone.utc) + timedelta(days=4)
    b_res = client.post(
        "/api/v1/bookings",
        json={
            "field_id": field.id,
            "machine_type_id": mt.id,
            "requested_start": start.isoformat(),
            "estimated_quantity": "3.00",
        },
        headers=_hdr(f1_u),
    )
    assert b_res.status_code == 201
    booking_id = b_res.json()["id"]

    alloc_count_before = db_session.scalar(select(func.count()).select_from(Allocation)) or 0
    job_count_before = db_session.scalar(select(func.count()).select_from(Job)) or 0

    sug_res = client.post(
        "/api/v1/allocation/suggest",
        json={"booking_id": booking_id},
        headers=_hdr(admin),
    )
    assert sug_res.status_code == 200
    assert (db_session.scalar(select(func.count()).select_from(Allocation)) or 0) == alloc_count_before
    assert (db_session.scalar(select(func.count()).select_from(Job)) or 0) == job_count_before

    # 5. Booking detail & list include joined display fields
    b_detail = client.get(f"/api/v1/bookings/{booking_id}", headers=_hdr(f1_u)).json()
    assert b_detail["farmer_name"] == "Fix1 Farmer 1"
    assert b_detail["field_name"] == "Fix1 Plot"
    assert b_detail["village_name"] == "__fix1_v__"
    assert b_detail["machine_type_name"] == "Fix1 Tractor"

    b_list = client.get("/api/v1/bookings", headers=_hdr(f1_u)).json()["items"]
    assert b_list[0]["farmer_name"] == "Fix1 Farmer 1"
    assert b_list[0]["field_name"] == "Fix1 Plot"

    # 6. Confirm -> check schedule fields -> release -> explain returns allocation_id=None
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
    alloc_id = c_res.json()["id"]

    sched = client.get(
        f"/api/v1/schedule?from={(start - timedelta(hours=2)).isoformat().replace('+00:00','Z')}&to={(start + timedelta(hours=5)).isoformat().replace('+00:00','Z')}",
        headers=_hdr(admin),
    ).json()["items"]
    matching = [s for s in sched if s["allocation_id"] == alloc_id]
    assert len(matching) == 1
    assert matching[0]["status"] == "active"
    assert isinstance(matching[0]["travel_buffer_minutes"], int)

    assert client.post(f"/api/v1/allocation/{alloc_id}/release", headers=_hdr(admin)).status_code == 200

    explain = client.get(f"/api/v1/allocation/explain/{booking_id}", headers=_hdr(admin)).json()
    assert explain["booking_status"] == "requested"
    assert explain["allocation_id"] is None
    assert explain["stored_reason"] is None
