from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from psycopg.types.range import TimestamptzRange
from sqlalchemy import delete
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
    FuelLog,
    Invoice,
    Job,
    JobPhoto,
    Machine,
    MachineType,
    MaintenanceRecord,
    Notification,
    Operator,
    Payment,
    ToolRental,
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


def test_analytics_endpoints_hand_computed_and_rbac(
    client: TestClient,
    db_session: Session,
) -> None:
    # Isolate analytics totals inside this rolled-back transaction so hand-computed expectations are exact.
    db_session.execute(delete(Payment))
    db_session.execute(delete(Invoice))
    db_session.execute(delete(ToolRental))
    db_session.execute(delete(FuelLog))
    db_session.execute(delete(JobPhoto))
    db_session.execute(delete(Job))
    db_session.execute(delete(Allocation))
    db_session.execute(delete(Booking))
    db_session.execute(delete(MaintenanceRecord))
    db_session.execute(delete(Notification))
    db_session.execute(delete(Machine))
    db_session.execute(delete(Operator))
    db_session.flush()

    v1 = Village(name="__ana_v1__", latitude=Decimal("22.71"), longitude=Decimal("75.85"))
    v2 = Village(name="__ana_v2__", latitude=Decimal("22.80"), longitude=Decimal("75.90"))
    mt = MachineType(
        code="__ana_tractor__",
        name="Analytics Tractor",
        billing_unit="hour",
        rate=Decimal("1000.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    admin = User(name="Ana Admin", phone="9790000001", password_hash=hash_password("x"), role="admin")
    op_user = User(name="Ana Op", phone="9790000002", password_hash=hash_password("x"), role="operator")
    f1_user = User(name="Ana F1", phone="9790000003", password_hash=hash_password("x"), role="farmer")
    f2_user = User(name="Ana F2", phone="9790000004", password_hash=hash_password("x"), role="farmer")
    db_session.add_all([v1, v2, mt, admin, op_user, f1_user, f2_user])
    db_session.flush()

    farmer1 = Farmer(user_id=f1_user.id, village_id=v1.id)
    farmer2 = Farmer(user_id=f2_user.id, village_id=v2.id)
    operator = Operator(
        user_id=op_user.id,
        home_village_id=v1.id,
        skills=[mt.code],
        daily_wage=Decimal("600.00"),
    )
    m1 = Machine(machine_type_id=mt.id, name="Tractor A", status="available", home_village_id=v1.id)
    m2 = Machine(machine_type_id=mt.id, name="Tractor B", status="available", home_village_id=v2.id)
    db_session.add_all([farmer1, farmer2, operator, m1, m2])
    db_session.flush()

    field1 = Field(farmer_id=farmer1.id, village_id=v1.id, name="F1", area_acres=Decimal("3.00"))
    field2 = Field(farmer_id=farmer2.id, village_id=v2.id, name="F2", area_acres=Decimal("4.00"))
    db_session.add_all([field1, field2])
    db_session.flush()

    day1 = datetime(2027, 8, 2, 4, 0, tzinfo=timezone.utc)
    day2 = datetime(2027, 8, 3, 4, 0, tzinfo=timezone.utc)

    # Booking 1 (billed, 4h slot on m1 -> job confirmed 4.00h, invoice 4000.00, paid 2500.00 cash + 500.00 upi = 3000.00)
    b1 = Booking(
        farmer_id=farmer1.id,
        field_id=field1.id,
        machine_type_id=mt.id,
        requested_start=day1,
        estimated_duration_minutes=240,
        estimated_quantity=Decimal("4.00"),
        status="billed",
    )
    # Booking 2 (closed, 2h slot on m2 -> job completed 2.00h, invoice 2000.00, paid 2000.00 upi)
    b2 = Booking(
        farmer_id=farmer2.id,
        field_id=field2.id,
        machine_type_id=mt.id,
        requested_start=day2,
        estimated_duration_minutes=120,
        estimated_quantity=Decimal("2.00"),
        status="closed",
    )
    # Booking 3 (pending 'requested')
    b3 = Booking(
        farmer_id=farmer1.id,
        field_id=field1.id,
        machine_type_id=mt.id,
        requested_start=day2 + timedelta(days=1),
        estimated_duration_minutes=120,
        estimated_quantity=Decimal("2.00"),
        status="requested",
    )
    db_session.add_all([b1, b2, b3])
    db_session.flush()

    a1 = Allocation(
        booking_id=b1.id,
        machine_id=m1.id,
        operator_id=operator.id,
        slot=TimestamptzRange(day1, day1 + timedelta(hours=4), "[)"),
        status="active",
    )
    a2 = Allocation(
        booking_id=b2.id,
        machine_id=m2.id,
        operator_id=operator.id,
        slot=TimestamptzRange(day2, day2 + timedelta(hours=2), "[)"),
        status="active",
    )
    db_session.add_all([a1, a2])
    db_session.flush()

    j1 = Job(booking_id=b1.id, allocation_id=a1.id, status="confirmed", hours_worked=Decimal("4.00"))
    j2 = Job(booking_id=b2.id, allocation_id=a2.id, status="completed", hours_worked=Decimal("2.00"))
    db_session.add_all([j1, j2])
    db_session.flush()

    inv1 = Invoice(
        booking_id=b1.id,
        farmer_id=farmer1.id,
        quantity=Decimal("4.00"),
        unit="hour",
        rate=Decimal("1000.00"),
        subtotal=Decimal("4000.00"),
        discount=Decimal("0.00"),
        extra_charges=Decimal("0.00"),
        total=Decimal("4000.00"),
        status="partial",
    )
    inv2 = Invoice(
        booking_id=b2.id,
        farmer_id=farmer2.id,
        quantity=Decimal("2.00"),
        unit="hour",
        rate=Decimal("1000.00"),
        subtotal=Decimal("2000.00"),
        discount=Decimal("0.00"),
        extra_charges=Decimal("0.00"),
        total=Decimal("2000.00"),
        status="paid",
    )
    db_session.add_all([inv1, inv2])
    db_session.flush()

    db_session.add_all(
        [
            Payment(
                invoice_id=inv1.id,
                amount=Decimal("2500.00"),
                method="cash",
                paid_at=day1 + timedelta(hours=5),
                recorded_by=admin.id,
            ),
            Payment(
                invoice_id=inv1.id,
                amount=Decimal("500.00"),
                method="upi",
                paid_at=day1 + timedelta(hours=6),
                recorded_by=admin.id,
            ),
            Payment(
                invoice_id=inv2.id,
                amount=Decimal("2000.00"),
                method="upi",
                paid_at=day2 + timedelta(hours=3),
                recorded_by=admin.id,
            ),
            FuelLog(machine_id=m1.id, job_id=j1.id, litres=Decimal("10.00"), cost=Decimal("950.00")),
            MaintenanceRecord(
                machine_id=m2.id,
                kind="service",
                status="done",
                description="Filter",
                reported_by=admin.id,
                cost=Decimal("450.00"),
            ),
        ]
    )
    db_session.flush()

    # Non-admin gets 403
    assert client.get("/api/v1/analytics/summary", headers=_auth_header(f1_user)).status_code == 403

    # 1. Summary:
    # revenue_total = 2500 + 500 + 2000 = 5000.00
    # billed_total = 4000 + 2000 = 6000.00
    # outstanding_total = 1000.00
    # cash_total = 2500.00, upi_total = 2500.00
    # jobs_completed = 2, bookings_pending = 1
    # running_cost_total = fuel (950) + maint (450) + operator wages (2 * 600 = 1200) = 2600.00
    s_res = client.get("/api/v1/analytics/summary", headers=_auth_header(admin))
    assert s_res.status_code == 200
    s = s_res.json()
    assert s["revenue_total"] == "5000.00"
    assert s["billed_total"] == "6000.00"
    assert s["outstanding_total"] == "1000.00"
    assert s["cash_total"] == "2500.00"
    assert s["upi_total"] == "2500.00"
    assert s["jobs_completed"] == 2
    assert s["bookings_pending"] == 1
    assert s["running_cost_total"] == "2600.00"

    # 2. Revenue by machine: Tractor A = 3000.00 (1 job, 4.00h), Tractor B = 2000.00 (1 job, 2.00h)
    rbm = client.get("/api/v1/analytics/revenue-by-machine", headers=_auth_header(admin)).json()["items"]
    by_name = {item["machine_name"]: item for item in rbm}
    assert by_name["Tractor A"]["revenue"] == "3000.00"
    assert by_name["Tractor A"]["jobs"] == 1
    assert by_name["Tractor A"]["hours"] == "4.00"
    assert by_name["Tractor B"]["revenue"] == "2000.00"
    assert by_name["Tractor B"]["hours"] == "2.00"

    # 3. Utilisation over a 10-hour window covering day1 [04:00, 14:00]:
    # Tractor A booked 4.00h / 10.00h = 40.00%; Tractor B = 0.00%
    from_iso = day1.isoformat().replace("+00:00", "Z")
    to_iso = (day1 + timedelta(hours=10)).isoformat().replace("+00:00", "Z")
    util = client.get(
        f"/api/v1/analytics/utilisation?from={from_iso}&to={to_iso}",
        headers=_auth_header(admin),
    ).json()["items"]
    util_map = {item["machine_name"]: item for item in util}
    assert util_map["Tractor A"]["booked_hours"] == "4.00"
    assert util_map["Tractor A"]["available_hours"] == "10.00"
    assert util_map["Tractor A"]["utilisation_percent"] == "40.00"
    assert util_map["Tractor B"]["utilisation_percent"] == "0.00"

    # 4. Dues by village: only v1 has outstanding (1000.00, 1 farmer)
    dues = client.get("/api/v1/analytics/dues-by-village", headers=_auth_header(admin)).json()["items"]
    assert len(dues) == 1
    assert dues[0]["village_name"] == "__ana_v1__"
    assert dues[0]["outstanding"] == "1000.00"
    assert dues[0]["farmers_count"] == 1

    # 5. Revenue trend by day: day1 = 3000.00, day2 = 2000.00; by week = 1 bucket of 5000.00
    trend_day = client.get("/api/v1/analytics/revenue-trend?group=day", headers=_auth_header(admin)).json()["items"]
    assert [item["revenue"] for item in trend_day] == ["3000.00", "2000.00"]
    trend_week = client.get("/api/v1/analytics/revenue-trend?group=week", headers=_auth_header(admin)).json()["items"]
    assert [item["revenue"] for item in trend_week] == ["5000.00"]

    # 6. Operator payments: 2 jobs, 6.00 hours, daily_wage 600.00, estimated_pay 1200.00
    ops = client.get("/api/v1/analytics/operator-payments", headers=_auth_header(admin)).json()["items"]
    assert len(ops) == 1
    assert ops[0]["operator_name"] == "Ana Op"
    assert ops[0]["jobs"] == 2
    assert ops[0]["hours"] == "6.00"
    assert ops[0]["estimated_pay"] == "1200.00"
