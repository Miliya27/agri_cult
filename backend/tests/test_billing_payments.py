from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from decimal import Decimal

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
    GroupRate,
    Invoice,
    Job,
    Machine,
    MachineType,
    Operator,
    User,
    Village,
)
from app.services.billing_service import compute_invoice_amounts, generate_invoice


@pytest.mark.parametrize(
    ("quantity", "rate", "discount_pct", "expected_subtotal", "expected_discount", "expected_total"),
    [
        # tractor 3.5h @ 1000.00 = 3500.00
        (Decimal("3.50"), Decimal("1000.00"), None, Decimal("3500.00"), Decimal("0.00"), Decimal("3500.00")),
        # seed drill 4.4 acres @ 900.00 = 3960.00
        (Decimal("4.40"), Decimal("900.00"), None, Decimal("3960.00"), Decimal("0.00"), Decimal("3960.00")),
        # combine 10 acres @ 2000.00 = 20000.00
        (Decimal("10.00"), Decimal("2000.00"), None, Decimal("20000.00"), Decimal("0.00"), Decimal("20000.00")),
        # 5% group discount on 3960.00 -> 198.00 discount -> 3762.00
        (Decimal("4.40"), Decimal("900.00"), Decimal("5.00"), Decimal("3960.00"), Decimal("198.00"), Decimal("3762.00")),
        # rounding half-up edge case: 1.005 * 100.00 = 100.50; 5% of 100.50 = 5.025 -> 5.03 -> 95.47
        (Decimal("1.005"), Decimal("100.00"), Decimal("5.00"), Decimal("100.50"), Decimal("5.03"), Decimal("95.47")),
    ],
)
def test_billing_math_table(
    quantity: Decimal,
    rate: Decimal,
    discount_pct: Decimal | None,
    expected_subtotal: Decimal,
    expected_discount: Decimal,
    expected_total: Decimal,
) -> None:
    subtotal, discount, total = compute_invoice_amounts(
        quantity=quantity,
        rate=rate,
        discount_percent=discount_pct,
    )
    assert subtotal == expected_subtotal
    assert discount == expected_discount
    assert total == expected_total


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
def billing_seed(db_session: Session) -> dict[str, object]:
    v1 = Village(
        name="__test_bill_v1__",
        latitude=Decimal("22.719600"),
        longitude=Decimal("75.857700"),
    )
    v2 = Village(
        name="__test_bill_v2__",
        latitude=Decimal("22.800000"),
        longitude=Decimal("75.900000"),
    )
    group_rate = GroupRate(name="__test_bill_group__", discount_percent=Decimal("5.00"))
    mt_drill = MachineType(
        code="__test_bill_drill__",
        name="Seed Drill",
        billing_unit="acre",
        rate=Decimal("900.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    admin = User(
        name="Billing Admin",
        phone="9810000001",
        password_hash=hash_password("Passw0rd!"),
        role="admin",
    )
    op_user = User(
        name="Billing Op",
        phone="9810000002",
        password_hash=hash_password("Passw0rd!"),
        role="operator",
    )
    f1_user = User(
        name="Billing Farmer 1",
        phone="9810000003",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    f2_user = User(
        name="Billing Farmer 2",
        phone="9810000004",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    db_session.add_all([v1, v2, group_rate, mt_drill, admin, op_user, f1_user, f2_user])
    db_session.flush()

    farmer1 = Farmer(user_id=f1_user.id, village_id=v1.id)
    farmer2 = Farmer(user_id=f2_user.id, village_id=v2.id, group_rate_id=group_rate.id)
    operator = Operator(
        user_id=op_user.id,
        home_village_id=v1.id,
        skills=[mt_drill.code],
        daily_wage=Decimal("600.00"),
    )
    machine = Machine(
        machine_type_id=mt_drill.id,
        name="Billing Drill",
        status="available",
        home_village_id=v1.id,
    )
    db_session.add_all([farmer1, farmer2, operator, machine])
    db_session.flush()

    field1 = Field(farmer_id=farmer1.id, village_id=v1.id, name="B Field 1", area_acres=Decimal("4.40"))
    field2 = Field(farmer_id=farmer2.id, village_id=v2.id, name="B Field 2", area_acres=Decimal("4.40"))
    db_session.add_all([field1, field2])
    db_session.flush()

    start = datetime(2027, 7, 1, 3, 30, tzinfo=timezone.utc)
    b1 = Booking(
        farmer_id=farmer1.id,
        field_id=field1.id,
        machine_type_id=mt_drill.id,
        requested_start=start,
        estimated_duration_minutes=180,
        estimated_quantity=Decimal("4.40"),
        status="completed",
    )
    b2 = Booking(
        farmer_id=farmer2.id,
        field_id=field2.id,
        machine_type_id=mt_drill.id,
        requested_start=start + timedelta(days=1),
        estimated_duration_minutes=180,
        estimated_quantity=Decimal("4.40"),
        status="completed",
    )
    db_session.add_all([b1, b2])
    db_session.flush()

    a1 = Allocation(
        booking_id=b1.id,
        machine_id=machine.id,
        operator_id=operator.id,
        slot=TimestamptzRange(start, start + timedelta(hours=3), "[)"),
        status="active",
    )
    a2 = Allocation(
        booking_id=b2.id,
        machine_id=machine.id,
        operator_id=operator.id,
        slot=TimestamptzRange(start + timedelta(days=1), start + timedelta(days=1, hours=3), "[)"),
        status="active",
    )
    db_session.add_all([a1, a2])
    db_session.flush()

    j1 = Job(
        booking_id=b1.id,
        allocation_id=a1.id,
        status="completed",
        area_acres=Decimal("4.40"),
    )
    j2 = Job(
        booking_id=b2.id,
        allocation_id=a2.id,
        status="completed",
        area_acres=Decimal("4.40"),
    )
    db_session.add_all([j1, j2])
    db_session.flush()

    return {
        "v1": v1,
        "v2": v2,
        "admin": admin,
        "f1_user": f1_user,
        "f2_user": f2_user,
        "b1": b1,
        "b2": b2,
        "j1": j1,
        "j2": j2,
    }


def test_job_confirm_generates_invoice_and_partial_payments_close_booking(
    client: TestClient,
    db_session: Session,
    billing_seed: dict[str, object],
) -> None:
    v1 = billing_seed["v1"]
    admin = billing_seed["admin"]
    f1_user = billing_seed["f1_user"]
    f2_user = billing_seed["f2_user"]
    b1 = billing_seed["b1"]
    b2 = billing_seed["b2"]
    j1 = billing_seed["j1"]
    j2 = billing_seed["j2"]
    assert (
        isinstance(v1, Village)
        and isinstance(admin, User)
        and isinstance(f1_user, User)
        and isinstance(f2_user, User)
        and isinstance(b1, Booking)
        and isinstance(b2, Booking)
        and isinstance(j1, Job)
        and isinstance(j2, Job)
    )

    # Confirm j1 -> creates invoice for 3960.00, moves booking completed -> billed
    c1 = client.post(f"/api/v1/jobs/{j1.id}/confirm", headers=_auth_header(f1_user))
    assert c1.status_code == 200
    assert c1.json()["status"] == "confirmed"
    db_session.refresh(b1)
    assert b1.status == "billed"

    # Idempotency check: calling generate_invoice again returns the same invoice
    inv1_a = generate_invoice(db_session, j1, f1_user)
    inv1_b = generate_invoice(db_session, j1, f1_user)
    assert inv1_a.id == inv1_b.id
    assert inv1_a.total == Decimal("3960.00")

    # Confirm j2 (5% group discount -> 3762.00)
    c2 = client.post(f"/api/v1/jobs/{j2.id}/confirm", headers=_auth_header(f2_user))
    assert c2.status_code == 200
    inv2_res = client.get("/api/v1/invoices", headers=_auth_header(f2_user))
    assert inv2_res.status_code == 200
    assert inv2_res.json()["total"] == 1
    assert inv2_res.json()["items"][0]["total"] == "3762.00"
    assert inv2_res.json()["items"][0]["discount"] == "198.00"

    # Farmer 1 cannot read Farmer 2's invoice -> 403
    inv2_id = inv2_res.json()["items"][0]["id"]
    assert client.get(f"/api/v1/invoices/{inv2_id}", headers=_auth_header(f1_user)).status_code == 403

    # Farmer cannot record payments -> 403
    assert (
        client.post(
            f"/api/v1/invoices/{inv1_a.id}/payments",
            json={"amount": "2000.00", "method": "upi"},
            headers=_auth_header(f1_user),
        ).status_code
        == 403
    )

    # Partial payment 2000.00 -> partial, balance 1960.00
    p1 = client.post(
        f"/api/v1/invoices/{inv1_a.id}/payments",
        json={"amount": "2000.00", "method": "upi", "reference": "UPI123"},
        headers=_auth_header(admin),
    )
    assert p1.status_code == 201
    p1_body = p1.json()
    assert p1_body["total"] == "3960.00"
    assert p1_body["paid"] == "2000.00"
    assert p1_body["balance"] == "1960.00"
    assert p1_body["invoice_status"] == "partial"

    # Overpayment 1960.01 -> 409 OVERPAYMENT
    over = client.post(
        f"/api/v1/invoices/{inv1_a.id}/payments",
        json={"amount": "1960.01", "method": "cash"},
        headers=_auth_header(admin),
    )
    assert over.status_code == 409
    assert over.json()["code"] == "OVERPAYMENT"

    # Final payment 1960.00 -> paid, balance 0.00, booking billed -> closed
    p2 = client.post(
        f"/api/v1/invoices/{inv1_a.id}/payments",
        json={"amount": "1960.00", "method": "cash"},
        headers=_auth_header(admin),
    )
    assert p2.status_code == 201
    p2_body = p2.json()
    assert p2_body["paid"] == "3960.00"
    assert p2_body["balance"] == "0.00"
    assert p2_body["invoice_status"] == "paid"

    db_session.refresh(b1)
    assert b1.status == "closed"

    # GET /invoices/{id} includes payments list, paid, balance
    inv1_detail = client.get(f"/api/v1/invoices/{inv1_a.id}", headers=_auth_header(f1_user))
    assert inv1_detail.status_code == 200
    assert inv1_detail.json()["paid"] == "3960.00"
    assert inv1_detail.json()["balance"] == "0.00"
    assert len(inv1_detail.json()["payments"]) == 2

    # GET /payments filtered by village_id
    pay_list = client.get(
        f"/api/v1/payments?village_id={v1.id}",
        headers=_auth_header(admin),
    )
    assert pay_list.status_code == 200
    assert pay_list.json()["total"] == 2
