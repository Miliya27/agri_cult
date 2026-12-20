from collections.abc import Generator
from datetime import timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.db import engine, get_db
from app.core.security import create_access_token, hash_password
from app.main import create_app
from app.models import Farmer, MachineType, Operator, User, Village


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


@pytest.fixture
def actors(db_session: Session) -> dict[str, User]:
    v = Village(name="__rbac_v__", latitude=Decimal("22.71"), longitude=Decimal("75.85"))
    mt = MachineType(
        code="__rbac_mt__",
        name="RBAC Machine",
        billing_unit="hour",
        rate=Decimal("1000.00"),
        deposit=Decimal("0.00"),
        needs_operator=True,
    )
    admin = User(name="RBAC Admin", phone="9780000001", password_hash=hash_password("x"), role="admin")
    op_user = User(name="RBAC Op", phone="9780000002", password_hash=hash_password("x"), role="operator")
    farmer_user = User(name="RBAC Farmer", phone="9780000003", password_hash=hash_password("x"), role="farmer")
    inactive_user = User(
        name="RBAC Inactive",
        phone="9780000004",
        password_hash=hash_password("x"),
        role="farmer",
        is_active=False,
    )
    db_session.add_all([v, mt, admin, op_user, farmer_user, inactive_user])
    db_session.flush()

    db_session.add(Farmer(user_id=farmer_user.id, village_id=v.id))
    db_session.add(
        Operator(
            user_id=op_user.id,
            home_village_id=v.id,
            skills=[mt.code],
            daily_wage=Decimal("600.00"),
        )
    )
    db_session.flush()
    return {
        "admin": admin,
        "operator": op_user,
        "farmer": farmer_user,
        "inactive": inactive_user,
    }


def _hdr(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user_id=user.id, role=user.role)}"}


def test_auth_token_edge_cases(client: TestClient, actors: dict[str, User]) -> None:
    farmer = actors["farmer"]
    inactive = actors["inactive"]

    # Missing token
    r_missing = client.get("/api/v1/auth/me")
    assert r_missing.status_code == 401
    assert r_missing.json()["code"] == "NOT_AUTHENTICATED"

    # Expired token
    expired = create_access_token(
        user_id=farmer.id, role=farmer.role, expires_delta=timedelta(minutes=-5)
    )
    r_exp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert r_exp.status_code == 401
    assert r_exp.json()["code"] == "INVALID_TOKEN"

    # Tampered token (alter signature characters)
    valid = create_access_token(user_id=farmer.id, role=farmer.role)
    parts = valid.split(".")
    tampered_sig = ("A" if parts[2][0] != "A" else "B") + parts[2][1:]
    tampered = f"{parts[0]}.{parts[1]}.{tampered_sig}"
    r_tampered = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tampered}"})
    assert r_tampered.status_code == 401
    assert r_tampered.json()["code"] == "INVALID_TOKEN"

    # Inactive user token
    r_inactive = client.get("/api/v1/auth/me", headers=_hdr(inactive))
    assert r_inactive.status_code == 401
    assert r_inactive.json()["code"] == "INVALID_TOKEN"


# (method, path, body, expected_status_by_role: anon, farmer, operator, admin)
ROLE_MATRIX: list[tuple[str, str, dict[str, object] | None, tuple[int, int, int, int]]] = [
    ("GET", "/api/v1/auth/me", None, (401, 200, 200, 200)),
    ("GET", "/api/v1/villages", None, (200, 200, 200, 200)),
    ("GET", "/api/v1/machine-types", None, (401, 200, 200, 200)),
    ("GET", "/api/v1/notifications", None, (401, 200, 200, 200)),
    ("GET", "/api/v1/farmers", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/fields", None, (401, 200, 403, 200)),
    ("GET", "/api/v1/machines", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/machines/service-due", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/operators", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/bookings", None, (401, 200, 200, 200)),
    ("GET", "/api/v1/jobs", None, (401, 200, 200, 200)),
    ("GET", "/api/v1/invoices", None, (401, 200, 403, 200)),
    ("GET", "/api/v1/payments", None, (401, 200, 403, 200)),
    ("GET", "/api/v1/tool-rentals", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/maintenance", None, (401, 403, 403, 200)),
    (
        "GET",
        "/api/v1/schedule?from=2027-01-01T00:00:00Z&to=2027-01-02T00:00:00Z",
        None,
        (401, 403, 403, 200),
    ),
    ("GET", "/api/v1/analytics/summary", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/analytics/revenue-by-machine", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/analytics/utilisation", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/analytics/dues-by-village", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/analytics/revenue-trend", None, (401, 403, 403, 200)),
    ("GET", "/api/v1/analytics/operator-payments", None, (401, 403, 403, 200)),
    (
        "POST",
        "/api/v1/allocation/suggest-batch",
        {"date": "2027-01-01"},
        (401, 403, 403, 200),
    ),
]


@pytest.mark.parametrize("method,path,body,expected", ROLE_MATRIX)
def test_role_access_matrix(
    client: TestClient,
    actors: dict[str, User],
    method: str,
    path: str,
    body: dict[str, object] | None,
    expected: tuple[int, int, int, int],
) -> None:
    roles_and_headers: list[tuple[str, dict[str, str]]] = [
        ("anonymous", {}),
        ("farmer", _hdr(actors["farmer"])),
        ("operator", _hdr(actors["operator"])),
        ("admin", _hdr(actors["admin"])),
    ]
    for (role_name, headers), expected_code in zip(roles_and_headers, expected, strict=True):
        res = client.request(method, path, json=body, headers=headers)
        assert res.status_code == expected_code, (
            f"{method} {path} as {role_name}: expected {expected_code}, got {res.status_code} ({res.text})"
        )
