from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import SessionLocal, engine, get_db
from app.core.errors import APIError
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
    MaintenanceRecord,
    Operator,
    User,
    Village,
    VillageDistance,
)
from app.services.allocation_service import confirm_allocation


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
def alloc_seed(db_session: Session) -> dict[str, object]:
    v1 = Village(
        name="__test_alloc_v1__",
        latitude=Decimal("22.719600"),
        longitude=Decimal("75.857700"),
    )
    v2 = Village(
        name="__test_alloc_v2__",
        latitude=Decimal("22.800000"),
        longitude=Decimal("75.900000"),
    )
    mt = MachineType(
        code="__test_alloc_sd__",
        name="Seed Drill",
        billing_unit="acre",
        rate=Decimal("900.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    admin = User(
        name="Alloc Admin",
        phone="9840000001",
        password_hash=hash_password("Passw0rd!"),
        role="admin",
    )
    op_user = User(
        name="Alloc Operator",
        phone="9840000002",
        password_hash=hash_password("Passw0rd!"),
        role="operator",
    )
    f_user = User(
        name="Alloc Farmer",
        phone="9840000003",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    db_session.add_all([v1, v2, mt, admin, op_user, f_user])
    db_session.flush()

    db_session.add_all(
        [
            VillageDistance(from_village_id=v1.id, to_village_id=v2.id, travel_minutes=20),
            VillageDistance(from_village_id=v2.id, to_village_id=v1.id, travel_minutes=20),
        ]
    )

    farmer = Farmer(user_id=f_user.id, village_id=v1.id)
    operator = Operator(
        user_id=op_user.id,
        home_village_id=v1.id,
        skills=[mt.code],
        daily_wage=Decimal("600.00"),
        is_available=True,
    )
    m_avail = Machine(
        machine_type_id=mt.id,
        name="SD Avail 1",
        status="available",
        home_village_id=v1.id,
    )
    m_maint = Machine(
        machine_type_id=mt.id,
        name="SD Open Maint",
        status="available",
        home_village_id=v1.id,
    )
    db_session.add_all([farmer, operator, m_avail, m_maint])
    db_session.flush()

    maint_rec = MaintenanceRecord(
        machine_id=m_maint.id,
        kind="service",
        status="open",
        description="Scheduled service",
        reported_by=admin.id,
    )
    field = Field(
        farmer_id=farmer.id,
        village_id=v2.id,
        name="Alloc Plot",
        area_acres=Decimal("4.00"),
    )
    db_session.add_all([maint_rec, field])
    db_session.flush()

    req_start = datetime(2027, 3, 10, 3, 30, tzinfo=timezone.utc)  # 09:00 IST
    b1 = Booking(
        farmer_id=farmer.id,
        field_id=field.id,
        machine_type_id=mt.id,
        requested_start=req_start,
        estimated_duration_minutes=120,
        estimated_quantity=Decimal("4.00"),
        priority=2,
        status="requested",
    )
    b2 = Booking(
        farmer_id=farmer.id,
        field_id=field.id,
        machine_type_id=mt.id,
        requested_start=req_start,
        estimated_duration_minutes=120,
        estimated_quantity=Decimal("4.00"),
        priority=1,
        status="requested",
    )
    db_session.add_all([b1, b2])
    db_session.flush()

    return {
        "admin": admin,
        "operator": operator,
        "m_avail": m_avail,
        "m_maint": m_maint,
        "b1": b1,
        "b2": b2,
        "req_start": req_start,
    }


def test_suggest_excludes_open_maintenance_and_confirm_creates_job_and_conflict(
    client: TestClient,
    db_session: Session,
    alloc_seed: dict[str, object],
) -> None:
    admin = alloc_seed["admin"]
    m_avail = alloc_seed["m_avail"]
    m_maint = alloc_seed["m_maint"]
    b1 = alloc_seed["b1"]
    b2 = alloc_seed["b2"]
    assert (
        isinstance(admin, User)
        and isinstance(m_avail, Machine)
        and isinstance(m_maint, Machine)
        and isinstance(b1, Booking)
        and isinstance(b2, Booking)
    )

    sug_res = client.post(
        "/api/v1/allocation/suggest",
        json={"booking_id": b1.id},
        headers=_auth_header(admin),
    )
    assert sug_res.status_code == 200
    sug_body = sug_res.json()
    assert sug_body["allocation_status"] == "suggested"
    assert sug_body["suggestion"]["machine_id"] == m_avail.id
    assert any(r["machine_id"] == m_maint.id for r in sug_body["rejected"])

    sug = sug_body["suggestion"]
    confirm_res = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": b1.id,
            "machine_id": sug["machine_id"],
            "operator_id": sug["operator_id"],
            "slot_start": sug["slot_start"],
            "slot_end": sug["slot_end"],
        },
        headers=_auth_header(admin),
    )
    assert confirm_res.status_code == 201
    confirm_body = confirm_res.json()
    assert confirm_body["status"] == "active"
    assert confirm_body["travel_buffer_minutes"] == 20

    db_session.refresh(b1)
    assert b1.status == "allocated"
    job = db_session.scalar(select(Job).where(Job.id == confirm_body["job_id"]))
    assert job is not None
    assert job.status == "assigned"

    # Confirming the same machine & overlapping slot for b2 -> 409 SLOT_CONFLICT
    conflict_res = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": b2.id,
            "machine_id": sug["machine_id"],
            "operator_id": sug["operator_id"],
            "slot_start": sug["slot_start"],
            "slot_end": sug["slot_end"],
        },
        headers=_auth_header(admin),
    )
    assert conflict_res.status_code == 409
    assert conflict_res.json()["code"] == "SLOT_CONFLICT"
    assert "alternatives" in conflict_res.json()

    # Schedule endpoint returns the active allocation
    sched_res = client.get(
        "/api/v1/schedule?from=2027-03-10T00:00:00Z&to=2027-03-10T23:59:59Z",
        headers=_auth_header(admin),
    )
    assert sched_res.status_code == 200
    assert any(item["allocation_id"] == confirm_body["id"] for item in sched_res.json()["items"])

    # Release returns booking to requested
    rel_res = client.post(
        f"/api/v1/allocation/{confirm_body['id']}/release",
        headers=_auth_header(admin),
    )
    assert rel_res.status_code == 200
    assert rel_res.json()["status"] == "released"
    assert rel_res.json()["booking_status"] == "requested"


def test_batch_suggest_does_not_overlap_or_commit(
    client: TestClient,
    db_session: Session,
    alloc_seed: dict[str, object],
) -> None:
    admin = alloc_seed["admin"]
    b1 = alloc_seed["b1"]
    b2 = alloc_seed["b2"]
    assert isinstance(admin, User) and isinstance(b1, Booking) and isinstance(b2, Booking)

    batch_res = client.post(
        "/api/v1/allocation/suggest-batch",
        json={"date": "2027-03-10"},
        headers=_auth_header(admin),
    )
    assert batch_res.status_code == 200
    body = batch_res.json()
    items = body["items"]
    test_items = [item for item in items if item["booking_id"] in {b1.id, b2.id}]
    assert len(test_items) == 2

    # Higher priority b2 should be ordered before b1
    assert [item["booking_id"] for item in test_items] == [b2.id, b1.id]

    s_a = test_items[0]["suggestion"]
    s_b = test_items[1]["suggestion"]
    assert s_a is not None and s_b is not None
    start_a = datetime.fromisoformat(s_a["slot_start"].replace("Z", "+00:00"))
    end_a = datetime.fromisoformat(s_a["slot_end"].replace("Z", "+00:00"))
    start_b = datetime.fromisoformat(s_b["slot_start"].replace("Z", "+00:00"))
    end_b = datetime.fromisoformat(s_b["slot_end"].replace("Z", "+00:00"))
    assert end_a <= start_b or end_b <= start_a

    # Batch must NOT commit allocations or change booking statuses
    db_session.refresh(b1)
    db_session.refresh(b2)
    assert b1.status == "requested"
    assert b2.status == "requested"


def test_simultaneous_confirm_requests_one_succeeds_one_gets_409() -> None:
    # Uses two real committed sessions so PostgreSQL GiST exclusion constraint
    # arbitrates the concurrent race between two independent transactions.
    created_ids: dict[str, list[int]] = {
        "jobs": [],
        "allocations": [],
        "bookings": [],
        "fields": [],
        "machines": [],
        "operators": [],
        "farmers": [],
        "users": [],
        "machine_types": [],
        "villages": [],
    }
    req_start = datetime(2027, 4, 15, 3, 30, tzinfo=timezone.utc)
    slot_end = req_start + timedelta(hours=2)

    try:
        with SessionLocal() as setup_db:
            v = Village(
                name="__test_conc_village__",
                latitude=Decimal("22.719600"),
                longitude=Decimal("75.857700"),
            )
            mt = MachineType(
                code="__test_conc_mt__",
                name="Conc Tractor",
                billing_unit="hour",
                rate=Decimal("1000.00"),
                deposit=Decimal("0.00"),
                needs_operator=True,
            )
            admin = User(
                name="Conc Admin",
                phone="9830000001",
                password_hash="x",
                role="admin",
            )
            op_user = User(
                name="Conc Op",
                phone="9830000002",
                password_hash="x",
                role="operator",
            )
            f_user = User(
                name="Conc Farmer",
                phone="9830000003",
                password_hash="x",
                role="farmer",
            )
            setup_db.add_all([v, mt, admin, op_user, f_user])
            setup_db.flush()
            created_ids["villages"].append(v.id)
            created_ids["machine_types"].append(mt.id)
            created_ids["users"].extend([admin.id, op_user.id, f_user.id])

            farmer = Farmer(user_id=f_user.id, village_id=v.id)
            operator = Operator(
                user_id=op_user.id,
                home_village_id=v.id,
                skills=[mt.code],
                daily_wage=Decimal("600.00"),
            )
            machine = Machine(
                machine_type_id=mt.id,
                name="Conc Machine",
                status="available",
                home_village_id=v.id,
            )
            setup_db.add_all([farmer, operator, machine])
            setup_db.flush()
            created_ids["farmers"].append(farmer.id)
            created_ids["operators"].append(operator.id)
            created_ids["machines"].append(machine.id)

            field = Field(
                farmer_id=farmer.id,
                village_id=v.id,
                name="Conc Field",
                area_acres=Decimal("3.00"),
            )
            setup_db.add(field)
            setup_db.flush()
            created_ids["fields"].append(field.id)

            b1 = Booking(
                farmer_id=farmer.id,
                field_id=field.id,
                machine_type_id=mt.id,
                requested_start=req_start,
                estimated_duration_minutes=120,
                estimated_quantity=Decimal("2.00"),
                status="requested",
            )
            b2 = Booking(
                farmer_id=farmer.id,
                field_id=field.id,
                machine_type_id=mt.id,
                requested_start=req_start,
                estimated_duration_minutes=120,
                estimated_quantity=Decimal("2.00"),
                status="requested",
            )
            setup_db.add_all([b1, b2])
            setup_db.flush()
            created_ids["bookings"].extend([b1.id, b2.id])
            setup_db.commit()

            admin_id = admin.id
            machine_id = machine.id
            operator_id = operator.id
            booking_ids = [b1.id, b2.id]

        barrier = Barrier(2)

        def _worker(bid: int) -> tuple[str, int | str]:
            with SessionLocal() as thread_db:
                actor = thread_db.get(User, admin_id)
                assert actor is not None
                barrier.wait(timeout=10)
                try:
                    alloc, job = confirm_allocation(
                        thread_db,
                        booking_id=bid,
                        machine_id=machine_id,
                        operator_id=operator_id,
                        slot_start=req_start,
                        slot_end=slot_end,
                        actor=actor,
                    )
                    return ("ok", alloc.id)
                except APIError as exc:
                    return ("err", exc.status_code, exc.code)  # type: ignore[return-value]

        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(_worker, booking_ids))

        ok_outcomes = [o for o in outcomes if o[0] == "ok"]
        err_outcomes = [o for o in outcomes if o[0] == "err"]
        assert len(ok_outcomes) == 1
        assert len(err_outcomes) == 1
        assert err_outcomes[0][1] == 409
        assert err_outcomes[0][2] == "SLOT_CONFLICT"
    finally:
        with SessionLocal() as cleanup_db:
            if created_ids["bookings"]:
                cleanup_db.execute(
                    delete(Job).where(Job.booking_id.in_(created_ids["bookings"]))
                )
                cleanup_db.execute(
                    delete(Allocation).where(
                        Allocation.booking_id.in_(created_ids["bookings"])
                    )
                )
                cleanup_db.execute(
                    delete(Booking).where(Booking.id.in_(created_ids["bookings"]))
                )
            if created_ids["fields"]:
                cleanup_db.execute(
                    delete(Field).where(Field.id.in_(created_ids["fields"]))
                )
            if created_ids["machines"]:
                cleanup_db.execute(
                    delete(Machine).where(Machine.id.in_(created_ids["machines"]))
                )
            if created_ids["operators"]:
                cleanup_db.execute(
                    delete(Operator).where(Operator.id.in_(created_ids["operators"]))
                )
            if created_ids["farmers"]:
                cleanup_db.execute(
                    delete(Farmer).where(Farmer.id.in_(created_ids["farmers"]))
                )
            if created_ids["users"]:
                cleanup_db.execute(
                    delete(User).where(User.id.in_(created_ids["users"]))
                )
            if created_ids["machine_types"]:
                cleanup_db.execute(
                    delete(MachineType).where(
                        MachineType.id.in_(created_ids["machine_types"])
                    )
                )
            if created_ids["villages"]:
                cleanup_db.execute(
                    delete(Village).where(Village.id.in_(created_ids["villages"]))
                )
            cleanup_db.commit()
