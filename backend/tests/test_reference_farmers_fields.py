from collections.abc import Generator
from datetime import datetime, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import engine, get_db
from app.core.security import create_access_token, hash_password
from app.main import create_app
from app.models import (
    Booking,
    Farmer,
    Field,
    GroupRate,
    MachineType,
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
def sample_data(db_session: Session) -> dict[str, object]:
    v1 = Village(
        name="__test_v1__",
        latitude=Decimal("22.719600"),
        longitude=Decimal("75.857700"),
    )
    v2 = Village(
        name="__test_v2__",
        latitude=Decimal("22.800000"),
        longitude=Decimal("75.900000"),
    )
    group_rate = GroupRate(
        name="__test_group_a__",
        discount_percent=Decimal("5.00"),
    )
    mt = MachineType(
        code="__test_seed_drill__",
        name="Seed Drill",
        billing_unit="acre",
        rate=Decimal("900.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    db_session.add_all([v1, v2, group_rate, mt])
    db_session.flush()

    admin_user = User(
        name="Admin Test",
        phone="9870000001",
        password_hash=hash_password("Passw0rd!"),
        role="admin",
    )
    op_user = User(
        name="Operator Test",
        phone="9870000002",
        password_hash=hash_password("Passw0rd!"),
        role="operator",
    )
    f1_user = User(
        name="Ramesh Patel",
        phone="9870000003",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    f2_user = User(
        name="Suresh Verma",
        phone="9870000004",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    db_session.add_all([admin_user, op_user, f1_user, f2_user])
    db_session.flush()

    farmer1 = Farmer(user_id=f1_user.id, village_id=v1.id)
    farmer2 = Farmer(user_id=f2_user.id, village_id=v2.id)
    db_session.add_all([farmer1, farmer2])
    db_session.flush()

    return {
        "v1": v1,
        "v2": v2,
        "group_rate": group_rate,
        "mt": mt,
        "admin": admin_user,
        "operator": op_user,
        "f1_user": f1_user,
        "f2_user": f2_user,
        "farmer1": farmer1,
        "farmer2": farmer2,
    }


def test_get_villages_is_public_and_returns_paginated(
    client: TestClient,
    sample_data: dict[str, object],
) -> None:
    public_res = client.get("/api/v1/villages?limit=50&offset=0")
    assert public_res.status_code == 200
    public_body = public_res.json()
    assert "items" in public_body and "total" in public_body

    f1_user = sample_data["f1_user"]
    assert isinstance(f1_user, User)
    res = client.get("/api/v1/villages?limit=50&offset=0", headers=_auth_header(f1_user))
    assert res.status_code == 200
    body = res.json()
    assert "items" in body and "total" in body
    names = {item["name"] for item in body["items"]}
    assert "__test_v1__" in names
    assert "__test_v2__" in names


def test_get_machine_types_requires_auth_and_includes_rates(
    client: TestClient,
    sample_data: dict[str, object],
) -> None:
    unauth = client.get("/api/v1/machine-types")
    assert unauth.status_code == 401

    op_user = sample_data["operator"]
    assert isinstance(op_user, User)
    res = client.get("/api/v1/machine-types", headers=_auth_header(op_user))
    assert res.status_code == 200
    body = res.json()
    assert "items" in body and "total" in body
    by_code = {item["code"]: item for item in body["items"]}
    assert "__test_seed_drill__" in by_code
    sd = by_code["__test_seed_drill__"]
    assert sd["billing_unit"] == "acre"
    assert sd["rate"] == "900.00"
    assert sd["deposit"] == "0.00"


def test_list_farmers_admin_only_and_filters(
    client: TestClient,
    sample_data: dict[str, object],
) -> None:
    f1_user = sample_data["f1_user"]
    admin_user = sample_data["admin"]
    v1 = sample_data["v1"]
    assert isinstance(f1_user, User) and isinstance(admin_user, User) and isinstance(v1, Village)

    forbidden = client.get("/api/v1/farmers", headers=_auth_header(f1_user))
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "FORBIDDEN"

    res = client.get(
        f"/api/v1/farmers?village_id={v1.id}&search=9870000003",
        headers=_auth_header(admin_user),
    )
    assert res.status_code == 200
    body = res.json()
    assert body["total"] == 1
    assert len(body["items"]) == 1
    assert body["items"][0]["name"] == "Ramesh Patel"
    assert body["items"][0]["phone"] == "9870000003"


def test_farmer_detail_and_patch_ownership_and_admin_access(
    client: TestClient,
    sample_data: dict[str, object],
) -> None:
    f1_user = sample_data["f1_user"]
    f2_user = sample_data["f2_user"]
    admin_user = sample_data["admin"]
    farmer1 = sample_data["farmer1"]
    farmer2 = sample_data["farmer2"]
    group_rate = sample_data["group_rate"]
    v2 = sample_data["v2"]
    assert (
        isinstance(f1_user, User)
        and isinstance(f2_user, User)
        and isinstance(admin_user, User)
        and isinstance(farmer1, Farmer)
        and isinstance(farmer2, Farmer)
        and isinstance(group_rate, GroupRate)
        and isinstance(v2, Village)
    )

    own_get = client.get(f"/api/v1/farmers/{farmer1.id}", headers=_auth_header(f1_user))
    assert own_get.status_code == 200
    assert own_get.json()["id"] == farmer1.id

    other_get = client.get(f"/api/v1/farmers/{farmer2.id}", headers=_auth_header(f1_user))
    assert other_get.status_code == 403
    assert other_get.json()["code"] == "FORBIDDEN"

    other_patch = client.patch(
        f"/api/v1/farmers/{farmer2.id}",
        json={"address_note": "hijack"},
        headers=_auth_header(f1_user),
    )
    assert other_patch.status_code == 403

    farmer_group_patch = client.patch(
        f"/api/v1/farmers/{farmer1.id}",
        json={"group_rate_id": group_rate.id},
        headers=_auth_header(f1_user),
    )
    assert farmer_group_patch.status_code == 403

    own_patch = client.patch(
        f"/api/v1/farmers/{farmer1.id}",
        json={"address_note": "Near temple", "village_id": v2.id},
        headers=_auth_header(f1_user),
    )
    assert own_patch.status_code == 200
    assert own_patch.json()["address_note"] == "Near temple"
    assert own_patch.json()["village_id"] == v2.id

    admin_patch = client.patch(
        f"/api/v1/farmers/{farmer1.id}",
        json={"group_rate_id": group_rate.id},
        headers=_auth_header(admin_user),
    )
    assert admin_patch.status_code == 200
    assert admin_patch.json()["group_rate_id"] == group_rate.id


def test_fields_crud_ownership_validation_and_in_use_delete(
    client: TestClient,
    db_session: Session,
    sample_data: dict[str, object],
) -> None:
    f1_user = sample_data["f1_user"]
    f2_user = sample_data["f2_user"]
    admin_user = sample_data["admin"]
    op_user = sample_data["operator"]
    farmer1 = sample_data["farmer1"]
    farmer2 = sample_data["farmer2"]
    v1 = sample_data["v1"]
    mt = sample_data["mt"]
    assert (
        isinstance(f1_user, User)
        and isinstance(f2_user, User)
        and isinstance(admin_user, User)
        and isinstance(op_user, User)
        and isinstance(farmer1, Farmer)
        and isinstance(farmer2, Farmer)
        and isinstance(v1, Village)
        and isinstance(mt, MachineType)
    )

    # Validation: area_acres must be > 0
    bad_area = client.post(
        "/api/v1/fields",
        json={"name": "Zero plot", "village_id": v1.id, "area_acres": "0.00"},
        headers=_auth_header(f1_user),
    )
    assert bad_area.status_code == 422

    # Operator cannot create or list fields
    op_res = client.get("/api/v1/fields", headers=_auth_header(op_user))
    assert op_res.status_code == 403

    # Farmer 1 creates a field
    create_res = client.post(
        "/api/v1/fields",
        json={
            "name": "North plot",
            "village_id": v1.id,
            "area_acres": "4.50",
            "crop_type": "soybean",
        },
        headers=_auth_header(f1_user),
    )
    assert create_res.status_code == 201
    field_id = create_res.json()["id"]
    assert create_res.json()["farmer_id"] == farmer1.id
    assert create_res.json()["area_acres"] == "4.50"

    # Farmer 2 creates a field
    create_f2 = client.post(
        "/api/v1/fields",
        json={"name": "South plot", "village_id": v1.id, "area_acres": "2.00"},
        headers=_auth_header(f2_user),
    )
    assert create_f2.status_code == 201
    f2_field_id = create_f2.json()["id"]

    # Farmer 1 sees only own fields
    f1_list = client.get("/api/v1/fields", headers=_auth_header(f1_user))
    assert f1_list.status_code == 200
    assert {item["id"] for item in f1_list.json()["items"]} == {field_id}
    assert f1_list.json()["total"] == 1

    # Admin sees all fields
    admin_list = client.get("/api/v1/fields?limit=100", headers=_auth_header(admin_user))
    assert admin_list.status_code == 200
    admin_ids = {item["id"] for item in admin_list.json()["items"]}
    assert {field_id, f2_field_id}.issubset(admin_ids)

    # Farmer 2 cannot read, patch, or delete Farmer 1's field
    assert client.get(f"/api/v1/fields/{field_id}", headers=_auth_header(f2_user)).status_code == 403
    patch_forbidden = client.patch(
        f"/api/v1/fields/{field_id}",
        json={"name": "Stolen"},
        headers=_auth_header(f2_user),
    )
    assert patch_forbidden.status_code == 403
    assert patch_forbidden.json()["code"] == "NOT_YOUR_FIELD"
    assert client.delete(f"/api/v1/fields/{field_id}", headers=_auth_header(f2_user)).status_code == 403

    # Farmer 1 can patch own field
    patch_ok = client.patch(
        f"/api/v1/fields/{field_id}",
        json={"area_acres": "5.25", "crop_type": "wheat"},
        headers=_auth_header(f1_user),
    )
    assert patch_ok.status_code == 200
    assert patch_ok.json()["area_acres"] == "5.25"
    assert patch_ok.json()["crop_type"] == "wheat"

    # Field with a booking cannot be deleted -> 409 FIELD_IN_USE
    booking = Booking(
        farmer_id=farmer1.id,
        field_id=field_id,
        machine_type_id=mt.id,
        requested_start=datetime(2027, 2, 1, 5, 30, tzinfo=timezone.utc),
        estimated_quantity=Decimal("5.25"),
        status="requested",
    )
    db_session.add(booking)
    db_session.flush()

    del_in_use = client.delete(f"/api/v1/fields/{field_id}", headers=_auth_header(f1_user))
    assert del_in_use.status_code == 409
    assert del_in_use.json()["code"] == "FIELD_IN_USE"

    # Admin can delete Farmer 2's unused field -> 204
    del_ok = client.delete(f"/api/v1/fields/{f2_field_id}", headers=_auth_header(admin_user))
    assert del_ok.status_code == 204
