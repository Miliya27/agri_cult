from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from psycopg.types.range import TimestamptzRange
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import engine, get_db
from app.core.errors import APIError
from app.core.security import create_access_token, hash_password
from app.main import create_app
from app.models import (
    Allocation,
    Booking,
    Farmer,
    Field,
    GroupRate,
    Machine,
    MachineType,
    Operator,
    User,
    Village,
)
from app.services.booking_service import ALLOWED_TRANSITIONS, transition_booking


@pytest.mark.parametrize(
    ("start_status", "end_status"),
    [
        ("requested", "allocated"),
        ("requested", "rejected"),
        ("requested", "cancelled"),
        ("allocated", "in_progress"),
        ("allocated", "cancelled"),
        ("allocated", "requested"),
        ("in_progress", "completed"),
        ("completed", "billed"),
        ("billed", "closed"),
    ],
)
def test_transition_booking_allowed(start_status: str, end_status: str) -> None:
    db = MagicMock(spec=Session)
    db.scalars.return_value.all.return_value = []
    booking = Booking(
        farmer_id=1,
        field_id=1,
        machine_type_id=1,
        requested_start=datetime(2026, 7, 2, 3, 30, tzinfo=timezone.utc),
        estimated_quantity=Decimal("4.50"),
        status=start_status,
    )
    actor = User(name="Actor", phone="9000000001", password_hash="x", role="admin")

    result = transition_booking(db, booking, end_status, actor)
    assert result.status == end_status
    db.flush.assert_called_once()


@pytest.mark.parametrize(
    ("start_status", "end_status"),
    [
        ("requested", "in_progress"),
        ("requested", "completed"),
        ("requested", "billed"),
        ("requested", "closed"),
        ("allocated", "completed"),
        ("allocated", "billed"),
        ("allocated", "rejected"),
        ("in_progress", "cancelled"),
        ("in_progress", "requested"),
        ("in_progress", "billed"),
        ("completed", "cancelled"),
        ("completed", "closed"),
        ("completed", "in_progress"),
        ("billed", "cancelled"),
        ("billed", "completed"),
        ("rejected", "requested"),
        ("cancelled", "requested"),
        ("closed", "requested"),
    ],
)
def test_transition_booking_disallowed_raises_409(
    start_status: str,
    end_status: str,
) -> None:
    assert end_status not in ALLOWED_TRANSITIONS.get(start_status, frozenset())
    db = MagicMock(spec=Session)
    booking = Booking(
        farmer_id=1,
        field_id=1,
        machine_type_id=1,
        requested_start=datetime(2026, 7, 2, 3, 30, tzinfo=timezone.utc),
        estimated_quantity=Decimal("4.50"),
        status=start_status,
    )
    actor = User(name="Actor", phone="9000000001", password_hash="x", role="admin")

    with pytest.raises(APIError) as exc_info:
        transition_booking(db, booking, end_status, actor)

    assert exc_info.value.status_code == 409
    assert exc_info.value.code == "INVALID_TRANSITION"
    assert booking.status == start_status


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
def booking_seed(db_session: Session) -> dict[str, object]:
    v1 = Village(
        name="__test_bk_v1__",
        latitude=Decimal("22.719600"),
        longitude=Decimal("75.857700"),
    )
    v2 = Village(
        name="__test_bk_v2__",
        latitude=Decimal("22.800000"),
        longitude=Decimal("75.900000"),
    )
    group_rate = GroupRate(name="__test_bk_group__", discount_percent=Decimal("5.00"))
    mt = MachineType(
        code="__test_bk_seed_drill__",
        name="Seed Drill",
        billing_unit="acre",
        rate=Decimal("900.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    admin = User(
        name="Booking Admin",
        phone="9850000001",
        password_hash=hash_password("Passw0rd!"),
        role="admin",
    )
    op_user = User(
        name="Booking Operator",
        phone="9850000002",
        password_hash=hash_password("Passw0rd!"),
        role="operator",
    )
    f1_user = User(
        name="Booking Farmer 1",
        phone="9850000003",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    f2_user = User(
        name="Booking Farmer 2",
        phone="9850000004",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    db_session.add_all([v1, v2, group_rate, mt, admin, op_user, f1_user, f2_user])
    db_session.flush()

    farmer1 = Farmer(user_id=f1_user.id, village_id=v1.id, group_rate_id=group_rate.id)
    farmer2 = Farmer(user_id=f2_user.id, village_id=v2.id)
    operator = Operator(
        user_id=op_user.id,
        home_village_id=v1.id,
        skills=[mt.code],
        daily_wage=Decimal("600.00"),
    )
    machine = Machine(
        machine_type_id=mt.id,
        name="Seed Drill Test",
        home_village_id=v1.id,
    )
    db_session.add_all([farmer1, farmer2, operator, machine])
    db_session.flush()

    field1 = Field(
        farmer_id=farmer1.id,
        village_id=v1.id,
        name="North plot",
        area_acres=Decimal("4.50"),
        crop_type="soybean",
    )
    field2 = Field(
        farmer_id=farmer2.id,
        village_id=v2.id,
        name="South plot",
        area_acres=Decimal("3.00"),
    )
    db_session.add_all([field1, field2])
    db_session.flush()

    return {
        "v1": v1,
        "v2": v2,
        "mt": mt,
        "admin": admin,
        "op_user": op_user,
        "operator": operator,
        "machine": machine,
        "f1_user": f1_user,
        "f2_user": f2_user,
        "farmer1": farmer1,
        "farmer2": farmer2,
        "field1": field1,
        "field2": field2,
    }


def test_create_booking_contract_and_ownership(
    client: TestClient,
    booking_seed: dict[str, object],
) -> None:
    f1_user = booking_seed["f1_user"]
    field1 = booking_seed["field1"]
    field2 = booking_seed["field2"]
    mt = booking_seed["mt"]
    assert (
        isinstance(f1_user, User)
        and isinstance(field1, Field)
        and isinstance(field2, Field)
        and isinstance(mt, MachineType)
    )

    ok = client.post(
        "/api/v1/bookings",
        json={
            "field_id": field1.id,
            "machine_type_id": mt.id,
            "requested_start": "2026-07-02T03:30:00Z",
            "estimated_quantity": "4.50",
            "notes": "After rain, soil ready",
        },
        headers=_auth_header(f1_user),
    )
    assert ok.status_code == 201
    body = ok.json()
    assert set(body.keys()) == {"id", "status", "priority", "estimated_cost", "machine_type"}
    assert body["status"] == "requested"
    assert body["priority"] == 2
    assert body["estimated_cost"] == "4050.00"
    assert body["machine_type"] == "Seed Drill"

    not_yours = client.post(
        "/api/v1/bookings",
        json={
            "field_id": field2.id,
            "machine_type_id": mt.id,
            "requested_start": "2026-07-02T03:30:00Z",
            "estimated_quantity": "3.00",
        },
        headers=_auth_header(f1_user),
    )
    assert not_yours.status_code == 403
    assert not_yours.json()["code"] == "NOT_YOUR_FIELD"

    missing_field = client.post(
        "/api/v1/bookings",
        json={
            "field_id": 9999999,
            "machine_type_id": mt.id,
            "requested_start": "2026-07-02T03:30:00Z",
            "estimated_quantity": "3.00",
        },
        headers=_auth_header(f1_user),
    )
    assert missing_field.status_code == 404
    assert missing_field.json()["code"] == "FIELD_NOT_FOUND"


def test_list_get_cancel_and_reject_bookings(
    client: TestClient,
    db_session: Session,
    booking_seed: dict[str, object],
) -> None:
    admin = booking_seed["admin"]
    op_user = booking_seed["op_user"]
    operator = booking_seed["operator"]
    machine = booking_seed["machine"]
    f1_user = booking_seed["f1_user"]
    f2_user = booking_seed["f2_user"]
    field1 = booking_seed["field1"]
    field2 = booking_seed["field2"]
    v1 = booking_seed["v1"]
    mt = booking_seed["mt"]
    assert (
        isinstance(admin, User)
        and isinstance(op_user, User)
        and isinstance(operator, Operator)
        and isinstance(machine, Machine)
        and isinstance(f1_user, User)
        and isinstance(f2_user, User)
        and isinstance(field1, Field)
        and isinstance(field2, Field)
        and isinstance(v1, Village)
        and isinstance(mt, MachineType)
    )

    b1 = client.post(
        "/api/v1/bookings",
        json={
            "field_id": field1.id,
            "machine_type_id": mt.id,
            "requested_start": "2026-07-02T03:30:00Z",
            "estimated_quantity": "4.50",
        },
        headers=_auth_header(f1_user),
    ).json()
    b2 = client.post(
        "/api/v1/bookings",
        json={
            "field_id": field2.id,
            "machine_type_id": mt.id,
            "requested_start": "2026-07-05T03:30:00Z",
            "estimated_quantity": "3.00",
        },
        headers=_auth_header(f2_user),
    ).json()

    # Link b1 to an active allocation for operator
    b1_row = db_session.get(Booking, b1["id"])
    assert b1_row is not None
    b1_row.status = "allocated"
    start = datetime(2026, 7, 2, 3, 30, tzinfo=timezone.utc)
    alloc = Allocation(
        booking_id=b1_row.id,
        machine_id=machine.id,
        operator_id=operator.id,
        slot=TimestamptzRange(start, start + timedelta(hours=3), "[)"),
        status="active",
    )
    db_session.add(alloc)
    db_session.flush()

    # Farmer sees only own
    f1_list = client.get("/api/v1/bookings", headers=_auth_header(f1_user)).json()
    assert [item["id"] for item in f1_list["items"]] == [b1["id"]]

    # Operator sees only bookings linked to their allocations
    op_list = client.get("/api/v1/bookings", headers=_auth_header(op_user)).json()
    assert [item["id"] for item in op_list["items"]] == [b1["id"]]
    assert client.get(f"/api/v1/bookings/{b2['id']}", headers=_auth_header(op_user)).status_code == 403

    # Admin filters by village_id, status, and date range
    admin_filtered = client.get(
        f"/api/v1/bookings?village_id={v1.id}&status=allocated"
        "&from=2026-07-01T00:00:00Z&to=2026-07-03T00:00:00Z",
        headers=_auth_header(admin),
    )
    assert admin_filtered.status_code == 200
    assert [item["id"] for item in admin_filtered.json()["items"]] == [b1["id"]]

    # Reject requires admin and non-blank reason
    assert (
        client.patch(
            f"/api/v1/bookings/{b2['id']}/reject",
            json={"reason": "No machine"},
            headers=_auth_header(f2_user),
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/bookings/{b2['id']}/reject",
            json={"reason": "   "},
            headers=_auth_header(admin),
        ).status_code
        == 422
    )
    rej = client.patch(
        f"/api/v1/bookings/{b2['id']}/reject",
        json={"reason": "Out of service window"},
        headers=_auth_header(admin),
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"

    # Cannot cancel an already rejected booking -> 409 INVALID_TRANSITION
    bad_cancel = client.patch(
        f"/api/v1/bookings/{b2['id']}/cancel",
        headers=_auth_header(f2_user),
    )
    assert bad_cancel.status_code == 409
    assert bad_cancel.json()["code"] == "INVALID_TRANSITION"

    # Cancelling allocated b1 transitions to cancelled and releases its allocation
    ok_cancel = client.patch(
        f"/api/v1/bookings/{b1['id']}/cancel",
        headers=_auth_header(f1_user),
    )
    assert ok_cancel.status_code == 200
    assert ok_cancel.json()["status"] == "cancelled"
    db_session.refresh(alloc)
    assert alloc.status == "released"
