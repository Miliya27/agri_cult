from collections.abc import Generator
from datetime import date, datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import engine, get_db
from app.core.security import create_access_token
from app.main import create_app
from app.models import (
    Allocation,
    Booking,
    FuelLog,
    Invoice,
    Job,
    JobPhoto,
    Machine,
    MaintenanceRecord,
    Operator,
    Payment,
    ToolRental,
    User,
)
from app.seed_demo import seed_demo_scenario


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


def _intervals_overlap(s1: datetime, e1: datetime, s2: datetime, e2: datetime) -> bool:
    return s1 < e2 and e1 > s2


def test_seed_demo_batch_suggest_and_explain(
    client: TestClient,
    db_session: Session,
) -> None:
    # Isolate scenario in this transaction from any pre-existing seeded bookings/fleet.
    db_session.execute(delete(Payment))
    db_session.execute(delete(Invoice))
    db_session.execute(delete(ToolRental))
    db_session.execute(delete(FuelLog))
    db_session.execute(delete(JobPhoto))
    db_session.execute(delete(Job))
    db_session.execute(delete(Allocation))
    db_session.execute(delete(Booking))
    db_session.execute(delete(MaintenanceRecord))
    db_session.execute(delete(Machine))
    db_session.execute(delete(Operator))
    db_session.flush()

    target_date = date(2027, 5, 20)
    scenario = seed_demo_scenario(db_session, target_date=target_date, phone_prefix="96")
    admin = scenario["admin"]
    tractor_maint = scenario["tractor_maint"]
    bookings = scenario["bookings"]
    assert (
        isinstance(admin, User)
        and isinstance(tractor_maint, Machine)
        and isinstance(bookings, list)
    )
    assert len(bookings) == 12

    batch_res = client.post(
        "/api/v1/allocation/suggest-batch",
        json={"date": target_date.isoformat()},
        headers=_auth_header(admin),
    )
    assert batch_res.status_code == 200
    items = batch_res.json()["items"]
    assert len(items) == 12

    # High-priority booking (bookings[0]) should be first in the batch.
    assert items[0]["booking_id"] == bookings[0].id

    machine_slots: dict[int, list[tuple[datetime, datetime]]] = {}
    operator_slots: dict[int, list[tuple[datetime, datetime]]] = {}
    pushed_or_unallocated = False

    requested_by_id = {b.id: b.requested_start for b in bookings}

    for item in items:
        sug = item["suggestion"]
        if sug is None:
            assert item["allocation_status"] == "no_resource"
            pushed_or_unallocated = True
            continue

        assert sug["machine_id"] != tractor_maint.id

        slot_start = datetime.fromisoformat(sug["slot_start"].replace("Z", "+00:00"))
        slot_end = datetime.fromisoformat(sug["slot_end"].replace("Z", "+00:00"))
        if slot_start > requested_by_id[item["booking_id"]]:
            pushed_or_unallocated = True

        for prev_start, prev_end in machine_slots.get(sug["machine_id"], []):
            assert not _intervals_overlap(slot_start, slot_end, prev_start, prev_end)
        machine_slots.setdefault(sug["machine_id"], []).append((slot_start, slot_end))

        if sug["operator_id"] is not None:
            for prev_start, prev_end in operator_slots.get(sug["operator_id"], []):
                assert not _intervals_overlap(slot_start, slot_end, prev_start, prev_end)
            operator_slots.setdefault(sug["operator_id"], []).append((slot_start, slot_end))

    assert pushed_or_unallocated is True

    # Confirm the first suggestion, then verify GET /allocation/explain/{booking_id}.
    first_sug = items[0]["suggestion"]
    assert first_sug is not None
    confirm_res = client.post(
        "/api/v1/allocation/confirm",
        json={
            "booking_id": items[0]["booking_id"],
            "machine_id": first_sug["machine_id"],
            "operator_id": first_sug["operator_id"],
            "slot_start": first_sug["slot_start"],
            "slot_end": first_sug["slot_end"],
        },
        headers=_auth_header(admin),
    )
    assert confirm_res.status_code == 201

    explain_res = client.get(
        f"/api/v1/allocation/explain/{items[0]['booking_id']}",
        headers=_auth_header(admin),
    )
    assert explain_res.status_code == 200
    explain_body = explain_res.json()
    assert explain_body["booking_id"] == items[0]["booking_id"]
    assert explain_body["booking_status"] == "allocated"
    assert explain_body["stored_reason"] == "Confirmed by admin"
    assert any(r["machine_id"] == tractor_maint.id for r in explain_body["rejected"])
