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
    Booking,
    Farmer,
    Field,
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
def fix4_seed(db_session: Session) -> dict[str, object]:
    v = Village(name="__fix4_v__", latitude=Decimal("22.71"), longitude=Decimal("75.85"))
    mt_tr = MachineType(
        code="__fix4_tr__",
        name="Fix4 Tractor",
        billing_unit="hour",
        rate=Decimal("1000.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    mt_tool = db_session.scalar(select(MachineType).where(MachineType.code == "small_tool"))
    if mt_tool is None:
        mt_tool = MachineType(
            code="small_tool",
            name="Small Tool",
            billing_unit="day",
            rate=Decimal("300.00"),
            deposit=Decimal("1000.00"),
            needs_operator=False,
        )
        db_session.add(mt_tool)

    admin = User(name="Fix4 Admin", phone="9740000001", password_hash=hash_password("x"), role="admin")
    op1_u = User(name="Fix4 Op 1", phone="9740000002", password_hash=hash_password("x"), role="operator")
    op2_u = User(name="Fix4 Op 2", phone="9740000003", password_hash=hash_password("x"), role="operator")
    f1_u = User(name="Fix4 Farmer 1", phone="9740000004", password_hash=hash_password("x"), role="farmer")
    f2_u = User(name="Fix4 Farmer 2", phone="9740000005", password_hash=hash_password("x"), role="farmer")
    db_session.add_all([v, mt_tr, admin, op1_u, op2_u, f1_u, f2_u])
    db_session.flush()

    farmer1 = Farmer(user_id=f1_u.id, village_id=v.id)
    farmer2 = Farmer(user_id=f2_u.id, village_id=v.id)
    op1 = Operator(user_id=op1_u.id, home_village_id=v.id, skills=[mt_tr.code], daily_wage=Decimal("600.00"))
    op2 = Operator(user_id=op2_u.id, home_village_id=v.id, skills=[mt_tr.code], daily_wage=Decimal("600.00"))
    m1 = Machine(machine_type_id=mt_tr.id, name="Fix4 Tractor A", status="available", home_village_id=v.id)
    m2 = Machine(machine_type_id=mt_tr.id, name="Fix4 Tractor B", status="available", home_village_id=v.id)
    m_unrelated = Machine(machine_type_id=mt_tr.id, name="Fix4 Tractor Unrelated", status="available", home_village_id=v.id)
    tool = Machine(machine_type_id=mt_tool.id, name="Fix4 Sprayer 1", status="available", home_village_id=v.id)
    db_session.add_all([farmer1, farmer2, op1, op2, m1, m2, m_unrelated, tool])
    db_session.flush()

    field1 = Field(farmer_id=farmer1.id, village_id=v.id, name="Fix4 Plot 1", area_acres=Decimal("3.00"))
    field2 = Field(farmer_id=farmer2.id, village_id=v.id, name="Fix4 Plot 2", area_acres=Decimal("2.00"))
    db_session.add_all([field1, field2])
    db_session.flush()

    start = datetime.now(timezone.utc) + timedelta(days=2)
    b1 = Booking(
        farmer_id=farmer1.id,
        field_id=field1.id,
        machine_type_id=mt_tr.id,
        requested_start=start,
        estimated_duration_minutes=180,
        estimated_quantity=Decimal("3.00"),
        status="requested",
    )
    b2 = Booking(
        farmer_id=farmer2.id,
        field_id=field2.id,
        machine_type_id=mt_tr.id,
        requested_start=start,
        estimated_duration_minutes=120,
        estimated_quantity=Decimal("2.00"),
        status="requested",
    )
    db_session.add_all([b1, b2])
    db_session.flush()

    return {
        "v": v,
        "admin": admin,
        "op1_u": op1_u,
        "op2_u": op2_u,
        "f1_u": f1_u,
        "f2_u": f2_u,
        "farmer1": farmer1,
        "op1": op1,
        "op2": op2,
        "m1": m1,
        "m2": m2,
        "m_unrelated": m_unrelated,
        "tool": tool,
        "field1": field1,
        "b1": b1,
        "b2": b2,
        "start": start,
    }


def _assert_job_display_fields(
    body: dict[str, object],
    *,
    machine: Machine,
    operator: Operator,
    operator_user: User,
    farmer: Farmer,
    farmer_user: User,
    field: Field,
    village: Village,
) -> None:
    assert body["machine_id"] == machine.id
    assert body["machine_name"] == machine.name
    assert body["operator_id"] == operator.id
    assert body["operator_name"] == operator_user.name
    assert body["farmer_id"] == farmer.id
    assert body["farmer_name"] == farmer_user.name
    assert body["field_id"] == field.id
    assert body["field_name"] == field.name
    assert body["village_id"] == village.id
    assert body["village_name"] == village.name
    assert body["scheduled_start"] is not None
    assert body["allocation_status"] == "active"


def test_job_display_fields_reallocation_operator_booking_and_breakdown_auth(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    fix4_seed: dict[str, object],
) -> None:
    monkeypatch.setattr(job_service, "UPLOADS_DIR", tmp_path)
    settings = job_service.get_settings()
    monkeypatch.setattr(settings, "supabase_url", "")
    monkeypatch.setattr(settings, "supabase_service_key", "")

    v = fix4_seed["v"]
    admin = fix4_seed["admin"]
    op1_u = fix4_seed["op1_u"]
    op2_u = fix4_seed["op2_u"]
    f1_u = fix4_seed["f1_u"]
    farmer1 = fix4_seed["farmer1"]
    op1 = fix4_seed["op1"]
    op2 = fix4_seed["op2"]
    m1 = fix4_seed["m1"]
    m2 = fix4_seed["m2"]
    m_unrelated = fix4_seed["m_unrelated"]
    field1 = fix4_seed["field1"]
    b1 = fix4_seed["b1"]
    b2 = fix4_seed["b2"]
    start = fix4_seed["start"]
    assert (
        isinstance(v, Village)
        and isinstance(admin, User)
        and isinstance(op1_u, User)
        and isinstance(op2_u, User)
        and isinstance(f1_u, User)
        and isinstance(farmer1, Farmer)
        and isinstance(op1, Operator)
        and isinstance(op2, Operator)
        and isinstance(m1, Machine)
        and isinstance(m2, Machine)
        and isinstance(m_unrelated, Machine)
        and isinstance(field1, Field)
        and isinstance(b1, Booking)
        and isinstance(b2, Booking)
        and isinstance(start, datetime)
    )
    end = start + timedelta(hours=3)

    # Confirm b1 on m1 + op1
    c1 = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": b1.id,
            "machine_id": m1.id,
            "operator_id": op1.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert c1.status_code == 201
    job_id = c1.json()["job_id"]

    # Operator sees job display fields on GET /jobs and GET /jobs/{id}
    j_list = client.get("/api/v1/jobs", headers=_hdr(op1_u)).json()["items"]
    assert len(j_list) == 1
    _assert_job_display_fields(
        j_list[0],
        machine=m1,
        operator=op1,
        operator_user=op1_u,
        farmer=farmer1,
        farmer_user=f1_u,
        field=field1,
        village=v,
    )
    j_detail = client.get(f"/api/v1/jobs/{job_id}", headers=_hdr(op1_u)).json()
    _assert_job_display_fields(
        j_detail,
        machine=m1,
        operator=op1,
        operator_user=op1_u,
        farmer=farmer1,
        farmer_user=f1_u,
        field=field1,
        village=v,
    )

    # Operator can see b1 in GET /bookings, cannot see unrelated b2
    op1_bookings = client.get("/api/v1/bookings", headers=_hdr(op1_u)).json()["items"]
    assert [item["id"] for item in op1_bookings] == [b1.id]
    assert client.get(f"/api/v1/bookings/{b2.id}", headers=_hdr(op1_u)).status_code == 403

    # Operator CANNOT report breakdown on unrelated machine m_unrelated -> 403
    unrel_bd = client.post(
        "/api/v1/maintenance/breakdown",
        json={"machine_id": m_unrelated.id, "description": "Not my machine"},
        headers=_hdr(op1_u),
    )
    assert unrel_bd.status_code == 403
    assert unrel_bd.json()["code"] == "FORBIDDEN"

    # Operator CAN report breakdown on their active job machine m1 -> 201 with machine_name
    own_bd = client.post(
        "/api/v1/maintenance/breakdown",
        json={"machine_id": m1.id, "description": "Coolant leak"},
        headers=_hdr(op1_u),
    )
    assert own_bd.status_code == 201
    assert own_bd.json()["record"]["machine_name"] == m1.name

    # After breakdown released allocation, op1 no longer sees stale unstarted b1 in GET /bookings
    assert client.get("/api/v1/bookings", headers=_hdr(op1_u)).json()["items"] == []
    assert client.get(f"/api/v1/bookings/{b1.id}", headers=_hdr(op1_u)).status_code == 403

    # Reallocate b1 to m2 + op2 -> JobResponse exposes NEW machine/operator
    c2 = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": b1.id,
            "machine_id": m2.id,
            "operator_id": op2.id,
            "slot_start": start.isoformat(),
            "slot_end": end.isoformat(),
        },
        headers=_hdr(admin),
    )
    assert c2.status_code == 201
    assert c2.json()["job_id"] == job_id

    # Verify start, complete, and confirm all return updated JobResponse display fields
    started = client.post(
        f"/api/v1/jobs/{job_id}/start",
        json={"start_meter": "100.0"},
        headers=_hdr(op2_u),
    )
    assert started.status_code == 200
    _assert_job_display_fields(
        started.json(),
        machine=m2,
        operator=op2,
        operator_user=op2_u,
        farmer=farmer1,
        farmer_user=f1_u,
        field=field1,
        village=v,
    )

    completed = client.post(
        f"/api/v1/jobs/{job_id}/complete",
        data={"end_meter": "103.0"},
        files={"photo": ("done.jpg", b"jpegdata", "image/jpeg")},
        headers=_hdr(op2_u),
    )
    assert completed.status_code == 200
    _assert_job_display_fields(
        completed.json(),
        machine=m2,
        operator=op2,
        operator_user=op2_u,
        farmer=farmer1,
        farmer_user=f1_u,
        field=field1,
        village=v,
    )

    confirmed = client.post(f"/api/v1/jobs/{job_id}/confirm", headers=_hdr(f1_u))
    assert confirmed.status_code == 200
    _assert_job_display_fields(
        confirmed.json(),
        machine=m2,
        operator=op2,
        operator_user=op2_u,
        farmer=farmer1,
        farmer_user=f1_u,
        field=field1,
        village=v,
    )

    # op2 preserves completed-job booking history in GET /bookings
    op2_bookings = client.get("/api/v1/bookings", headers=_hdr(op2_u)).json()["items"]
    assert [item["id"] for item in op2_bookings] == [b1.id]

    # Invoice & payment display fields
    inv_list = client.get("/api/v1/invoices", headers=_hdr(f1_u)).json()["items"]
    assert len(inv_list) == 1
    assert "payments" not in inv_list[0]
    assert inv_list[0]["farmer_name"] == f1_u.name
    assert inv_list[0]["machine_type_name"] == "Fix4 Tractor"
    inv_id = inv_list[0]["id"]

    pay_res = client.post(
        f"/api/v1/invoices/{inv_id}/payments",
        json={"amount": "1500.00", "method": "upi", "reference": "FIX4UPI"},
        headers=_hdr(admin),
    )
    assert pay_res.status_code == 201

    inv_detail = client.get(f"/api/v1/invoices/{inv_id}", headers=_hdr(f1_u)).json()
    assert inv_detail["farmer_name"] == f1_u.name
    assert inv_detail["machine_type_name"] == "Fix4 Tractor"
    assert len(inv_detail["payments"]) == 1
    assert inv_detail["payments"][0]["recorded_by"] == admin.id
    assert inv_detail["payments"][0]["recorded_by_name"] == admin.name

    pay_list = client.get("/api/v1/payments", headers=_hdr(f1_u)).json()["items"]
    assert len(pay_list) == 1
    assert pay_list[0]["recorded_by_name"] == admin.name


def test_maintenance_tool_rental_display_fields_and_422_validation_shape(
    client: TestClient,
    fix4_seed: dict[str, object],
) -> None:
    admin = fix4_seed["admin"]
    op1_u = fix4_seed["op1_u"]
    f1_u = fix4_seed["f1_u"]
    farmer1 = fix4_seed["farmer1"]
    op1 = fix4_seed["op1"]
    m1 = fix4_seed["m1"]
    m2 = fix4_seed["m2"]
    tool = fix4_seed["tool"]
    b1 = fix4_seed["b1"]
    start = fix4_seed["start"]
    assert (
        isinstance(admin, User)
        and isinstance(op1_u, User)
        and isinstance(f1_u, User)
        and isinstance(farmer1, Farmer)
        and isinstance(op1, Operator)
        and isinstance(m1, Machine)
        and isinstance(m2, Machine)
        and isinstance(tool, Machine)
        and isinstance(b1, Booking)
        and isinstance(start, datetime)
    )

    # Maintenance display fields (create, list, complete)
    m_create = client.post(
        "/api/v1/maintenance",
        json={"machine_id": m2.id, "kind": "service", "description": "Oil check"},
        headers=_hdr(admin),
    )
    assert m_create.status_code == 201
    assert m_create.json()["machine_name"] == m2.name
    rec_id = m_create.json()["id"]

    m_list = client.get(f"/api/v1/maintenance?machine_id={m2.id}", headers=_hdr(admin)).json()["items"]
    assert m_list[0]["machine_name"] == m2.name

    m_done = client.patch(
        f"/api/v1/maintenance/{rec_id}/complete",
        json={"parts_used": "Oil filter", "cost": "500.00"},
        headers=_hdr(admin),
    )
    assert m_done.status_code == 200
    assert m_done.json()["machine_name"] == m2.name

    # Tool rental display fields (issue, list, return)
    due = datetime.now(timezone.utc) + timedelta(days=2)
    t_issue = client.post(
        "/api/v1/tool-rentals",
        json={"farmer_id": farmer1.id, "machine_id": tool.id, "due_at": due.isoformat()},
        headers=_hdr(admin),
    )
    assert t_issue.status_code == 201
    assert t_issue.json()["machine_name"] == tool.name
    assert t_issue.json()["farmer_name"] == f1_u.name
    rental_id = t_issue.json()["id"]

    t_list = client.get("/api/v1/tool-rentals", headers=_hdr(admin)).json()["items"]
    matched = [r for r in t_list if r["id"] == rental_id]
    assert len(matched) == 1
    assert matched[0]["machine_name"] == tool.name
    assert matched[0]["farmer_name"] == f1_u.name

    t_ret = client.post(
        f"/api/v1/tool-rentals/{rental_id}/return",
        json={"condition_on_return": "good", "damage_charge": "0.00"},
        headers=_hdr(admin),
    )
    assert t_ret.status_code == 200
    assert t_ret.json()["machine_name"] == tool.name
    assert t_ret.json()["farmer_name"] == f1_u.name

    # Confirm 422 VALIDATION_ERROR shape across C6, C7, C8 endpoints
    c1 = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": b1.id,
            "machine_id": m1.id,
            "operator_id": op1.id,
            "slot_start": start.isoformat(),
            "slot_end": (start + timedelta(hours=3)).isoformat(),
        },
        headers=_hdr(admin),
    )
    assert c1.status_code == 201
    job_id = c1.json()["job_id"]

    # 1) Job complete multipart missing end_meter
    r_job_422 = client.post(
        f"/api/v1/jobs/{job_id}/complete",
        files={"photo": ("done.jpg", b"jpeg", "image/jpeg")},
        headers=_hdr(op1_u),
    )
    assert r_job_422.status_code == 422
    assert r_job_422.json()["code"] == "VALIDATION_ERROR"
    assert isinstance(r_job_422.json()["errors"], list)

    # 2) Invalid payment method
    r_pay_422 = client.post(
        "/api/v1/invoices/1/payments",
        json={"amount": "100.00", "method": "card"},
        headers=_hdr(admin),
    )
    assert r_pay_422.status_code == 422
    assert r_pay_422.json()["code"] == "VALIDATION_ERROR"
    assert any(e["field"] == "method" for e in r_pay_422.json()["errors"])

    # 3) Maintenance creation missing description
    r_maint_422 = client.post(
        "/api/v1/maintenance",
        json={"machine_id": m1.id, "kind": "service"},
        headers=_hdr(admin),
    )
    assert r_maint_422.status_code == 422
    assert r_maint_422.json()["code"] == "VALIDATION_ERROR"
    assert any(e["field"] == "description" for e in r_maint_422.json()["errors"])

    # 4) Tool rental creation missing due_at
    r_tool_422 = client.post(
        "/api/v1/tool-rentals",
        json={"farmer_id": farmer1.id, "machine_id": tool.id},
        headers=_hdr(admin),
    )
    assert r_tool_422.status_code == 422
    assert r_tool_422.json()["code"] == "VALIDATION_ERROR"
    assert any(e["field"] == "due_at" for e in r_tool_422.json()["errors"])
