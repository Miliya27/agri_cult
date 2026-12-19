from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from psycopg.types.range import TimestamptzRange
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
    Invoice,
    Machine,
    MachineType,
    Notification,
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


def _auth_header(user: User) -> dict[str, str]:
    token = create_access_token(user_id=user.id, role=user.role)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def ops_seed(db_session: Session) -> dict[str, object]:
    v = Village(
        name="__test_mt_v1__",
        latitude=Decimal("22.719600"),
        longitude=Decimal("75.857700"),
    )
    mt_tractor = MachineType(
        code="__test_mt_tractor__",
        name="Tractor + Rotavator",
        billing_unit="hour",
        rate=Decimal("1000.00"),
        deposit=Decimal("0.00"),
        service_interval_hours=250,
        needs_operator=True,
    )
    mt_tool = MachineType(
        code="small_tool",
        name="Small Tool",
        billing_unit="day",
        rate=Decimal("300.00"),
        deposit=Decimal("1000.00"),
        service_interval_hours=None,
        needs_operator=False,
    )
    existing_tool_mt = db_session.scalar(
        select(MachineType).where(MachineType.code == "small_tool")
    )
    if existing_tool_mt is not None:
        mt_tool = existing_tool_mt
    else:
        db_session.add(mt_tool)

    admin = User(
        name="Ops Admin",
        phone="9800000001",
        password_hash=hash_password("Passw0rd!"),
        role="admin",
    )
    op_user = User(
        name="Ops Operator",
        phone="9800000002",
        password_hash=hash_password("Passw0rd!"),
        role="operator",
    )
    f_user = User(
        name="Ops Farmer",
        phone="9800000003",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    db_session.add_all([v, mt_tractor, admin, op_user, f_user])
    db_session.flush()

    farmer = Farmer(user_id=f_user.id, village_id=v.id)
    operator = Operator(
        user_id=op_user.id,
        home_village_id=v.id,
        skills=[mt_tractor.code],
        daily_wage=Decimal("600.00"),
    )
    tractor = Machine(
        machine_type_id=mt_tractor.id,
        name="Ops Tractor 01",
        status="available",
        engine_hours=Decimal("300.0"),
        last_service_hours=Decimal("0.0"),
        home_village_id=v.id,
    )
    tool1 = Machine(
        machine_type_id=mt_tool.id,
        name="Ops Sprayer 01",
        status="available",
        home_village_id=v.id,
    )
    tool2 = Machine(
        machine_type_id=mt_tool.id,
        name="Ops Sprayer 02",
        status="available",
        home_village_id=v.id,
    )
    db_session.add_all([farmer, operator, tractor, tool1, tool2])
    db_session.flush()

    field = Field(
        farmer_id=farmer.id,
        village_id=v.id,
        name="Ops Field",
        area_acres=Decimal("3.00"),
    )
    db_session.add(field)
    db_session.flush()

    future_start = datetime.now(timezone.utc) + timedelta(days=2)
    booking = Booking(
        farmer_id=farmer.id,
        field_id=field.id,
        machine_type_id=mt_tractor.id,
        requested_start=future_start,
        estimated_duration_minutes=180,
        estimated_quantity=Decimal("3.00"),
        status="allocated",
    )
    db_session.add(booking)
    db_session.flush()

    alloc = Allocation(
        booking_id=booking.id,
        machine_id=tractor.id,
        operator_id=operator.id,
        slot=TimestamptzRange(future_start, future_start + timedelta(hours=3), "[)"),
        status="active",
    )
    db_session.add(alloc)
    db_session.flush()

    return {
        "admin": admin,
        "op_user": op_user,
        "f_user": f_user,
        "farmer": farmer,
        "tractor": tractor,
        "tool1": tool1,
        "tool2": tool2,
        "booking": booking,
        "alloc": alloc,
    }


def test_breakdown_releases_future_allocations_notifies_and_completes_service(
    client: TestClient,
    db_session: Session,
    ops_seed: dict[str, object],
) -> None:
    admin = ops_seed["admin"]
    op_user = ops_seed["op_user"]
    f_user = ops_seed["f_user"]
    tractor = ops_seed["tractor"]
    booking = ops_seed["booking"]
    alloc = ops_seed["alloc"]
    assert (
        isinstance(admin, User)
        and isinstance(op_user, User)
        and isinstance(f_user, User)
        and isinstance(tractor, Machine)
        and isinstance(booking, Booking)
        and isinstance(alloc, Allocation)
    )

    # Service-due endpoint includes tractor (300 - 0 >= 250)
    due_res = client.get("/api/v1/machines/service-due", headers=_auth_header(admin))
    assert due_res.status_code == 200
    assert any(m["id"] == tractor.id for m in due_res.json()["items"])

    # Operator reports breakdown -> releases future allocation, booking -> requested, notifies farmer & admin
    bd_res = client.post(
        "/api/v1/maintenance/breakdown",
        json={"machine_id": tractor.id, "description": "Hydraulic hose burst"},
        headers=_auth_header(op_user),
    )
    assert bd_res.status_code == 201
    bd_body = bd_res.json()
    assert bd_body["machine_status"] == "broken"
    assert len(bd_body["affected_bookings"]) == 1
    assert bd_body["affected_bookings"][0]["booking_id"] == booking.id
    assert bd_body["affected_bookings"][0]["status"] == "requested"

    db_session.refresh(alloc)
    assert alloc.status == "released"
    db_session.refresh(booking)
    assert booking.status == "requested"

    # Farmer receives notification and can mark it read
    f_notif_res = client.get("/api/v1/notifications?unread_only=true", headers=_auth_header(f_user))
    assert f_notif_res.status_code == 200
    assert f_notif_res.json()["total"] == 1
    notif_id = f_notif_res.json()["items"][0]["id"]

    # Operator cannot mark farmer's notification read
    assert (
        client.patch(
            f"/api/v1/notifications/{notif_id}/read",
            headers=_auth_header(op_user),
        ).status_code
        == 403
    )
    read_res = client.patch(
        f"/api/v1/notifications/{notif_id}/read",
        headers=_auth_header(f_user),
    )
    assert read_res.status_code == 200
    assert read_res.json()["is_read"] is True

    # Admin also received a notification
    a_notif_res = client.get("/api/v1/notifications?unread_only=true", headers=_auth_header(admin))
    assert a_notif_res.status_code == 200
    assert a_notif_res.json()["total"] >= 1

    # Complete breakdown record -> machine available
    bd_id = bd_body["record"]["id"]
    done_bd = client.patch(
        f"/api/v1/maintenance/{bd_id}/complete",
        json={"parts_used": "Hydraulic hose", "cost": "2500.00"},
        headers=_auth_header(admin),
    )
    assert done_bd.status_code == 200
    assert done_bd.json()["status"] == "done"

    # Schedule service & complete -> updates last_service_hours to 300.0
    svc_res = client.post(
        "/api/v1/maintenance",
        json={"machine_id": tractor.id, "kind": "service", "description": "250h service"},
        headers=_auth_header(admin),
    )
    assert svc_res.status_code == 201
    svc_id = svc_res.json()["id"]

    done_svc = client.patch(
        f"/api/v1/maintenance/{svc_id}/complete",
        json={"cost": "1800.00"},
        headers=_auth_header(admin),
    )
    assert done_svc.status_code == 200
    db_session.refresh(tractor)
    assert tractor.status == "available"
    assert tractor.last_service_hours == Decimal("300.0")


def test_tool_rentals_late_damaged_and_on_time_good_returns(
    client: TestClient,
    db_session: Session,
    ops_seed: dict[str, object],
) -> None:
    admin = ops_seed["admin"]
    farmer = ops_seed["farmer"]
    tool1 = ops_seed["tool1"]
    tool2 = ops_seed["tool2"]
    assert (
        isinstance(admin, User)
        and isinstance(farmer, Farmer)
        and isinstance(tool1, Machine)
        and isinstance(tool2, Machine)
    )

    due_past = datetime.now(timezone.utc) - timedelta(days=3)
    issue1 = client.post(
        "/api/v1/tool-rentals",
        json={
            "farmer_id": farmer.id,
            "machine_id": tool1.id,
            "due_at": due_past.isoformat(),
            "deposit_paid": "1000.00",
        },
        headers=_auth_header(admin),
    )
    assert issue1.status_code == 201
    r1_id = issue1.json()["id"]

    # Overdue filter includes r1
    overdue_res = client.get("/api/v1/tool-rentals?overdue=true", headers=_auth_header(admin))
    assert overdue_res.status_code == 200
    assert any(item["id"] == r1_id for item in overdue_res.json()["items"])

    # Late return of 3 days with damage 400 -> late_fee 900, total 1300 -> refund 0, extra_owed 300
    ret_late = client.post(
        f"/api/v1/tool-rentals/{r1_id}/return",
        json={
            "condition_on_return": "damaged",
            "damage_charge": "400.00",
            "returned_at": (due_past + timedelta(days=3, hours=1)).isoformat(),
        },
        headers=_auth_header(admin),
    )
    assert ret_late.status_code == 200
    late_body = ret_late.json()
    assert late_body["late_fee"] == "900.00"
    assert late_body["damage_charge"] == "400.00"
    assert late_body["refund_amount"] == "0.00"
    assert late_body["extra_owed"] == "300.00"
    assert late_body["invoice_id"] is not None

    inv = db_session.get(Invoice, late_body["invoice_id"])
    assert inv is not None
    assert inv.total == Decimal("300.00")
    assert inv.tool_rental_id == r1_id

    # On-time good return -> refunds 1000.00, extra_owed 0.00, no invoice
    due_future = datetime.now(timezone.utc) + timedelta(days=2)
    issue2 = client.post(
        "/api/v1/tool-rentals",
        json={
            "farmer_id": farmer.id,
            "machine_id": tool2.id,
            "due_at": due_future.isoformat(),
        },
        headers=_auth_header(admin),
    )
    assert issue2.status_code == 201
    r2_id = issue2.json()["id"]

    ret_good = client.post(
        f"/api/v1/tool-rentals/{r2_id}/return",
        json={
            "condition_on_return": "good",
            "damage_charge": "0.00",
            "returned_at": (due_future - timedelta(hours=2)).isoformat(),
        },
        headers=_auth_header(admin),
    )
    assert ret_good.status_code == 200
    good_body = ret_good.json()
    assert good_body["late_fee"] == "0.00"
    assert good_body["refund_amount"] == "1000.00"
    assert good_body["extra_owed"] == "0.00"
    assert good_body["invoice_id"] is None
