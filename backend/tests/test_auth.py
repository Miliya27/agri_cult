from collections.abc import Generator
from decimal import Decimal

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import engine, get_db
from app.core.security import hash_password, require_role
from app.main import create_app
from app.models import Farmer, User, Village


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    with engine.connect() as conn:
        outer = conn.begin()
        # Savepoints let route handlers call commit()/rollback() without persisting test rows.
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

    @test_app.get("/api/v1/_test/admin-only")
    def _admin_only(_admin: User = Depends(require_role("admin"))) -> dict[str, str]:
        return {"ok": "admin"}

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    test_app.dependency_overrides[get_db] = _override_get_db
    with TestClient(test_app) as test_client:
        yield test_client


@pytest.fixture
def test_village(db_session: Session) -> Village:
    village = Village(
        name="__test_auth_village__",
        latitude=Decimal("22.719600"),
        longitude=Decimal("75.857700"),
    )
    db_session.add(village)
    db_session.flush()
    return village


def test_register_creates_user_and_farmer(
    client: TestClient,
    db_session: Session,
    test_village: Village,
) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Ramesh Patel",
            "phone": "9888888001",
            "password": "Passw0rd!",
            "village_id": test_village.id,
        },
    )
    assert response.status_code == 201
    body = response.json()
    assert set(body.keys()) == {"id", "name", "phone", "role"}
    assert body["name"] == "Ramesh Patel"
    assert body["phone"] == "9888888001"
    assert body["role"] == "farmer"

    farmer = db_session.scalar(select(Farmer).where(Farmer.user_id == body["id"]))
    assert farmer is not None
    assert farmer.village_id == test_village.id


def test_register_duplicate_phone_returns_409(
    client: TestClient,
    test_village: Village,
) -> None:
    payload = {
        "name": "Ramesh Patel",
        "phone": "9888888002",
        "password": "Passw0rd!",
        "village_id": test_village.id,
    }
    first = client.post("/api/v1/auth/register", json=payload)
    assert first.status_code == 201

    duplicate = client.post("/api/v1/auth/register", json=payload)
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "PHONE_EXISTS"
    assert "detail" in duplicate.json()


def test_login_success_and_failure(
    client: TestClient,
    test_village: Village,
) -> None:
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Ramesh Patel",
            "phone": "9888888003",
            "password": "Passw0rd!",
            "village_id": test_village.id,
        },
    )

    ok = client.post(
        "/api/v1/auth/login",
        json={"phone": "9888888003", "password": "Passw0rd!"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["token_type"] == "bearer"
    assert isinstance(body["access_token"], str) and body["access_token"]
    assert set(body["user"].keys()) == {"id", "name", "role"}
    assert body["user"]["role"] == "farmer"

    bad_pw = client.post(
        "/api/v1/auth/login",
        json={"phone": "9888888003", "password": "wrong-password"},
    )
    assert bad_pw.status_code == 401
    assert bad_pw.json()["code"] == "INVALID_CREDENTIALS"

    missing = client.post(
        "/api/v1/auth/login",
        json={"phone": "9000099999", "password": "Passw0rd!"},
    )
    assert missing.status_code == 401
    assert missing.json()["code"] == "INVALID_CREDENTIALS"


def test_me_with_and_without_token(
    client: TestClient,
    test_village: Village,
) -> None:
    no_token = client.get("/api/v1/auth/me")
    assert no_token.status_code == 401
    assert no_token.json()["code"] == "NOT_AUTHENTICATED"

    bad_token = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not-a-valid-jwt"},
    )
    assert bad_token.status_code == 401
    assert bad_token.json()["code"] == "INVALID_TOKEN"

    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Ramesh Patel",
            "phone": "9888888004",
            "password": "Passw0rd!",
            "village_id": test_village.id,
        },
    )
    assert reg.status_code == 201
    login = client.post(
        "/api/v1/auth/login",
        json={"phone": "9888888004", "password": "Passw0rd!"},
    )
    token = login.json()["access_token"]

    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    body = me.json()
    assert body["id"] == reg.json()["id"]
    assert body["name"] == "Ramesh Patel"
    assert body["role"] == "farmer"
    assert isinstance(body["farmer_id"], int)
    assert body["operator_id"] is None


def test_admin_only_route_returns_403_for_farmer(
    client: TestClient,
    db_session: Session,
    test_village: Village,
) -> None:
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Farmer User",
            "phone": "9888888005",
            "password": "Passw0rd!",
            "village_id": test_village.id,
        },
    )
    farmer_token = client.post(
        "/api/v1/auth/login",
        json={"phone": "9888888005", "password": "Passw0rd!"},
    ).json()["access_token"]

    unauth = client.get("/api/v1/_test/admin-only")
    assert unauth.status_code == 401

    forbidden = client.get(
        "/api/v1/_test/admin-only",
        headers={"Authorization": f"Bearer {farmer_token}"},
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "FORBIDDEN"

    admin = User(
        name="Admin User",
        phone="9888888006",
        password_hash=hash_password("AdminPass!"),
        role="admin",
        is_active=True,
    )
    db_session.add(admin)
    db_session.flush()
    admin_token = client.post(
        "/api/v1/auth/login",
        json={"phone": "9888888006", "password": "AdminPass!"},
    ).json()["access_token"]

    allowed = client.get(
        "/api/v1/_test/admin-only",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert allowed.status_code == 200
    assert allowed.json() == {"ok": "admin"}
