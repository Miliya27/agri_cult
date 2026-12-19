from collections.abc import Generator
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import engine, get_db
from app.core.security import create_access_token, hash_password
from app.main import create_app
from app.models import MachineType, Operator, User, Village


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
def fleet_seed(db_session: Session) -> dict[str, object]:
    v1 = Village(
        name="__test_fleet_v1__",
        latitude=Decimal("22.719600"),
        longitude=Decimal("75.857700"),
    )
    v2 = Village(
        name="__test_fleet_v2__",
        latitude=Decimal("22.800000"),
        longitude=Decimal("75.900000"),
    )
    mt_tractor = MachineType(
        code="__test_tractor__",
        name="Test Tractor",
        billing_unit="hour",
        rate=Decimal("1000.00"),
        deposit=Decimal("0.00"),
        service_interval_hours=250,
        needs_operator=True,
    )
    mt_tool = MachineType(
        code="__test_tool__",
        name="Test Small Tool",
        billing_unit="day",
        rate=Decimal("300.00"),
        deposit=Decimal("1000.00"),
        service_interval_hours=None,
        needs_operator=False,
    )
    admin_user = User(
        name="Fleet Admin",
        phone="9860000001",
        password_hash=hash_password("Passw0rd!"),
        role="admin",
    )
    farmer_user = User(
        name="Fleet Farmer",
        phone="9860000002",
        password_hash=hash_password("Passw0rd!"),
        role="farmer",
    )
    db_session.add_all([v1, v2, mt_tractor, mt_tool, admin_user, farmer_user])
    db_session.flush()
    return {
        "v1": v1,
        "v2": v2,
        "mt_tractor": mt_tractor,
        "mt_tool": mt_tool,
        "admin": admin_user,
        "farmer": farmer_user,
    }


def test_machines_crud_filters_and_service_due(
    client: TestClient,
    fleet_seed: dict[str, object],
) -> None:
    admin = fleet_seed["admin"]
    farmer = fleet_seed["farmer"]
    v1 = fleet_seed["v1"]
    v2 = fleet_seed["v2"]
    mt_tractor = fleet_seed["mt_tractor"]
    mt_tool = fleet_seed["mt_tool"]
    assert (
        isinstance(admin, User)
        and isinstance(farmer, User)
        and isinstance(v1, Village)
        and isinstance(v2, Village)
        and isinstance(mt_tractor, MachineType)
        and isinstance(mt_tool, MachineType)
    )

    # Farmer cannot access admin fleet endpoints
    assert client.get("/api/v1/machines", headers=_auth_header(farmer)).status_code == 403
    assert (
        client.post(
            "/api/v1/machines",
            json={
                "machine_type_id": mt_tractor.id,
                "name": "Unauthorized",
                "home_village_id": v1.id,
            },
            headers=_auth_header(farmer),
        ).status_code
        == 403
    )

    # Create tractor not yet due for service (260 - 100 = 160 < 250)
    m1_res = client.post(
        "/api/v1/machines",
        json={
            "machine_type_id": mt_tractor.id,
            "name": "Tractor Test 01",
            "registration": "MP09TEST01",
            "status": "available",
            "engine_hours": "260.0",
            "last_service_hours": "100.0",
            "home_village_id": v1.id,
        },
        headers=_auth_header(admin),
    )
    assert m1_res.status_code == 201
    m1 = m1_res.json()
    assert m1["service_due"] is False

    # Create tractor already due for service (350 - 100 = 250 >= 250)
    m2_res = client.post(
        "/api/v1/machines",
        json={
            "machine_type_id": mt_tractor.id,
            "name": "Tractor Test 02",
            "status": "maintenance",
            "engine_hours": "350.0",
            "last_service_hours": "100.0",
            "home_village_id": v2.id,
        },
        headers=_auth_header(admin),
    )
    assert m2_res.status_code == 201
    m2 = m2_res.json()
    assert m2["service_due"] is True

    # Small tool has service_interval_hours=None -> service_due always False
    m3_res = client.post(
        "/api/v1/machines",
        json={
            "machine_type_id": mt_tool.id,
            "name": "Sprayer Test 01",
            "engine_hours": "500.0",
            "last_service_hours": "0.0",
            "home_village_id": v1.id,
        },
        headers=_auth_header(admin),
    )
    assert m3_res.status_code == 201
    assert m3_res.json()["service_due"] is False

    # Filter by machine_type_id and status
    filtered = client.get(
        f"/api/v1/machines?machine_type_id={mt_tractor.id}&status=maintenance",
        headers=_auth_header(admin),
    )
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["id"] == m2["id"]

    # GET /machines/{id}
    detail = client.get(f"/api/v1/machines/{m1['id']}", headers=_auth_header(admin))
    assert detail.status_code == 200
    assert detail.json()["name"] == "Tractor Test 01"

    # PATCH status + engine_hours triggers service_due
    for valid_status in ("maintenance", "broken", "retired", "available"):
        patch_status = client.patch(
            f"/api/v1/machines/{m1['id']}",
            json={"status": valid_status},
            headers=_auth_header(admin),
        )
        assert patch_status.status_code == 200
        assert patch_status.json()["status"] == valid_status

    invalid_status = client.patch(
        f"/api/v1/machines/{m1['id']}",
        json={"status": "scrapped"},
        headers=_auth_header(admin),
    )
    assert invalid_status.status_code == 422

    patch_hours = client.patch(
        f"/api/v1/machines/{m1['id']}",
        json={"engine_hours": "355.0"},
        headers=_auth_header(admin),
    )
    assert patch_hours.status_code == 200
    assert patch_hours.json()["service_due"] is True


def test_operators_crud_transaction_and_auth(
    client: TestClient,
    db_session: Session,
    fleet_seed: dict[str, object],
) -> None:
    admin = fleet_seed["admin"]
    farmer = fleet_seed["farmer"]
    v1 = fleet_seed["v1"]
    v2 = fleet_seed["v2"]
    mt_tractor = fleet_seed["mt_tractor"]
    mt_tool = fleet_seed["mt_tool"]
    assert (
        isinstance(admin, User)
        and isinstance(farmer, User)
        and isinstance(v1, Village)
        and isinstance(v2, Village)
        and isinstance(mt_tractor, MachineType)
        and isinstance(mt_tool, MachineType)
    )

    # Farmer cannot access operators
    assert client.get("/api/v1/operators", headers=_auth_header(farmer)).status_code == 403

    # Unknown skill rejected
    bad_skill = client.post(
        "/api/v1/operators",
        json={
            "name": "Bad Skill Op",
            "phone": "9860000010",
            "password": "OpPassw0rd!",
            "home_village_id": v1.id,
            "skills": ["nonexistent_machine"],
            "daily_wage": "600.00",
        },
        headers=_auth_header(admin),
    )
    assert bad_skill.status_code == 400
    assert bad_skill.json()["code"] == "INVALID_SKILL"

    # Admin creates operator (user + operator in one transaction)
    create_res = client.post(
        "/api/v1/operators",
        json={
            "name": "Mohan Operator",
            "phone": "9860000011",
            "password": "OpPassw0rd!",
            "home_village_id": v1.id,
            "skills": [mt_tractor.code],
            "daily_wage": "650.00",
            "is_available": True,
        },
        headers=_auth_header(admin),
    )
    assert create_res.status_code == 201
    op_data = create_res.json()
    assert op_data["name"] == "Mohan Operator"
    assert op_data["phone"] == "9860000011"
    assert op_data["skills"] == [mt_tractor.code]
    assert op_data["daily_wage"] == "650.00"
    assert op_data["is_available"] is True

    # Verify DB row and ability to log in with supplied initial password
    db_op = db_session.scalar(select(Operator).where(Operator.id == op_data["id"]))
    assert db_op is not None
    login_res = client.post(
        "/api/v1/auth/login",
        json={"phone": "9860000011", "password": "OpPassw0rd!"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["role"] == "operator"

    # Duplicate phone -> 409 PHONE_EXISTS
    dup_res = client.post(
        "/api/v1/operators",
        json={
            "name": "Dup Op",
            "phone": "9860000011",
            "password": "OpPassw0rd!",
            "home_village_id": v1.id,
            "skills": [],
            "daily_wage": "500.00",
        },
        headers=_auth_header(admin),
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["code"] == "PHONE_EXISTS"

    # GET /operators
    list_res = client.get("/api/v1/operators?is_available=true&limit=100", headers=_auth_header(admin))
    assert list_res.status_code == 200
    ids = {item["id"] for item in list_res.json()["items"]}
    assert op_data["id"] in ids

    # PATCH /operators/{id}
    patch_res = client.patch(
        f"/api/v1/operators/{op_data['id']}",
        json={
            "home_village_id": v2.id,
            "skills": [mt_tractor.code, mt_tool.code],
            "daily_wage": "700.00",
            "is_available": False,
        },
        headers=_auth_header(admin),
    )
    assert patch_res.status_code == 200
    patched = patch_res.json()
    assert patched["home_village_id"] == v2.id
    assert patched["skills"] == [mt_tractor.code, mt_tool.code]
    assert patched["daily_wage"] == "700.00"
    assert patched["is_available"] is False
