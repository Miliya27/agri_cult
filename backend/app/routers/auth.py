from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.errors import APIError
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.models.farmer import Farmer
from app.models.fleet import Operator
from app.models.location import Village
from app.models.user import User
from app.schemas.auth import (
    AuthUser,
    LoginRequest,
    LoginResponse,
    MeResponse,
    RegisterRequest,
    RegisterResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> RegisterResponse:
    existing = db.scalar(select(User).where(User.phone == payload.phone))
    if existing is not None:
        raise APIError(409, "Phone number already registered", "PHONE_EXISTS")

    village = db.get(Village, payload.village_id)
    if village is None:
        raise APIError(404, "Village not found", "VILLAGE_NOT_FOUND")

    user = User(
        name=payload.name,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        role="farmer",
        is_active=True,
    )
    try:
        db.add(user)
        db.flush()
        db.add(Farmer(user_id=user.id, village_id=village.id))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise APIError(409, "Phone number already registered", "PHONE_EXISTS") from exc

    db.refresh(user)
    return RegisterResponse.model_validate(user)


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> LoginResponse:
    user = db.scalar(select(User).where(User.phone == payload.phone))
    if (
        user is None
        or not user.is_active
        or not verify_password(payload.password, user.password_hash)
    ):
        raise APIError(401, "Invalid phone or password", "INVALID_CREDENTIALS")

    token = create_access_token(user_id=user.id, role=user.role)
    return LoginResponse(
        access_token=token,
        token_type="bearer",
        user=AuthUser.model_validate(user),
    )


@router.get("/me", response_model=MeResponse)
def read_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MeResponse:
    farmer_id = db.scalar(select(Farmer.id).where(Farmer.user_id == current_user.id))
    operator_id = db.scalar(select(Operator.id).where(Operator.user_id == current_user.id))
    return MeResponse(
        id=current_user.id,
        name=current_user.name,
        role=current_user.role,
        farmer_id=farmer_id,
        operator_id=operator_id,
    )
