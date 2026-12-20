from datetime import datetime

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.db import get_db
from app.core.dependencies import get_current_farmer
from app.core.errors import APIError
from app.core.security import require_role
from app.models.booking import Allocation, Booking
from app.models.farmer import Farmer, Field
from app.models.fleet import MachineType, Operator
from app.models.job import Job
from app.models.user import User
from app.schemas.booking import (
    BookingCreateRequest,
    BookingCreateResponse,
    BookingDetailResponse,
    BookingRejectRequest,
)
from app.schemas.common import PaginatedResponse
from app.services.booking_service import compute_estimated_cost, transition_booking

router = APIRouter(prefix="/bookings", tags=["bookings"])


def _to_booking_detail(booking: Booking) -> BookingDetailResponse:
    return BookingDetailResponse(
        id=booking.id,
        farmer_id=booking.farmer_id,
        farmer_name=booking.farmer.user.name,
        field_id=booking.field_id,
        field_name=booking.field.name,
        village_id=booking.field.village_id,
        village_name=booking.field.village.name,
        machine_type_id=booking.machine_type_id,
        machine_type=booking.machine_type.name,
        machine_type_name=booking.machine_type.name,
        requested_start=booking.requested_start,
        estimated_duration_minutes=booking.estimated_duration_minutes,
        estimated_quantity=booking.estimated_quantity,
        estimated_cost=compute_estimated_cost(
            booking.estimated_quantity, booking.machine_type.rate
        ),
        priority=booking.priority,
        status=booking.status,
        notes=booking.notes,
        created_at=booking.created_at,
        updated_at=booking.updated_at,
    )


def _get_booking_with_relations(db: Session, booking_id: int) -> Booking:
    booking = db.scalar(
        select(Booking)
        .options(
            joinedload(Booking.farmer).joinedload(Farmer.user),
            joinedload(Booking.field).joinedload(Field.village),
            joinedload(Booking.machine_type),
        )
        .where(Booking.id == booking_id)
    )
    if booking is None:
        raise APIError(404, "Booking not found", "BOOKING_NOT_FOUND")
    return booking


def _assert_booking_access(db: Session, booking: Booking, current_user: User) -> None:
    if current_user.role == "admin":
        return
    if current_user.role == "farmer":
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
        if farmer is None or booking.farmer_id != farmer.id:
            raise APIError(403, "Not authorized to access this booking", "FORBIDDEN")
        return
    if current_user.role == "operator":
        operator = db.scalar(select(Operator).where(Operator.user_id == current_user.id))
        if operator is None:
            raise APIError(403, "Not authorized to access this booking", "FORBIDDEN")
        has_alloc = db.scalar(
            select(Allocation.id)
            .where(
                Allocation.booking_id == booking.id,
                Allocation.operator_id == operator.id,
                or_(
                    Allocation.status == "active",
                    Allocation.job.has(Job.status != "assigned"),
                ),
            )
            .limit(1)
        )
        if has_alloc is None:
            raise APIError(403, "Not authorized to access this booking", "FORBIDDEN")
        return
    raise APIError(403, "Not authorized to access this booking", "FORBIDDEN")


@router.post("", response_model=BookingCreateResponse, status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreateRequest,
    farmer: Farmer = Depends(get_current_farmer),
    db: Session = Depends(get_db),
) -> BookingCreateResponse:
    field = db.get(Field, payload.field_id)
    if field is None:
        raise APIError(404, "Field not found", "FIELD_NOT_FOUND")
    if field.farmer_id != farmer.id:
        raise APIError(403, "You do not own this field", "NOT_YOUR_FIELD")

    machine_type = db.get(MachineType, payload.machine_type_id)
    if machine_type is None:
        raise APIError(404, "Machine type not found", "MACHINE_TYPE_NOT_FOUND")

    booking = Booking(
        farmer_id=farmer.id,
        field_id=field.id,
        machine_type_id=machine_type.id,
        requested_start=payload.requested_start,
        estimated_quantity=payload.estimated_quantity,
        priority=2,
        status="requested",
        notes=payload.notes,
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)

    return BookingCreateResponse(
        id=booking.id,
        status=booking.status,
        priority=booking.priority,
        estimated_cost=compute_estimated_cost(booking.estimated_quantity, machine_type.rate),
        machine_type=machine_type.name,
    )


@router.get("", response_model=PaginatedResponse[BookingDetailResponse])
def list_bookings(
    booking_status: str | None = Query(default=None, alias="status"),
    village_id: int | None = Query(default=None, gt=0),
    from_dt: datetime | None = Query(default=None, alias="from"),
    to_dt: datetime | None = Query(default=None, alias="to"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_role("farmer", "operator", "admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[BookingDetailResponse]:
    stmt = (
        select(Booking)
        .join(Booking.field)
        .options(
            joinedload(Booking.farmer).joinedload(Farmer.user),
            joinedload(Booking.field).joinedload(Field.village),
            joinedload(Booking.machine_type),
        )
    )
    count_stmt = select(func.count()).select_from(Booking).join(Booking.field)

    if current_user.role == "farmer":
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
        if farmer is None:
            return PaginatedResponse(items=[], total=0)
        stmt = stmt.where(Booking.farmer_id == farmer.id)
        count_stmt = count_stmt.where(Booking.farmer_id == farmer.id)
    elif current_user.role == "operator":
        operator = db.scalar(select(Operator).where(Operator.user_id == current_user.id))
        if operator is None:
            return PaginatedResponse(items=[], total=0)
        alloc_filter = Booking.allocations.any(
            (Allocation.operator_id == operator.id)
            & or_(
                Allocation.status == "active",
                Allocation.job.has(Job.status != "assigned"),
            )
        )
        stmt = stmt.where(alloc_filter)
        count_stmt = count_stmt.where(alloc_filter)

    if booking_status is not None:
        stmt = stmt.where(Booking.status == booking_status)
        count_stmt = count_stmt.where(Booking.status == booking_status)
    if village_id is not None:
        stmt = stmt.where(Field.village_id == village_id)
        count_stmt = count_stmt.where(Field.village_id == village_id)
    if from_dt is not None:
        stmt = stmt.where(Booking.requested_start >= from_dt)
        count_stmt = count_stmt.where(Booking.requested_start >= from_dt)
    if to_dt is not None:
        stmt = stmt.where(Booking.requested_start <= to_dt)
        count_stmt = count_stmt.where(Booking.requested_start <= to_dt)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(stmt.order_by(Booking.id.desc()).limit(limit).offset(offset)).all()
    return PaginatedResponse(
        items=[_to_booking_detail(row) for row in rows],
        total=total,
    )


@router.get("/{booking_id}", response_model=BookingDetailResponse)
def get_booking(
    booking_id: int,
    current_user: User = Depends(require_role("farmer", "operator", "admin")),
    db: Session = Depends(get_db),
) -> BookingDetailResponse:
    booking = _get_booking_with_relations(db, booking_id)
    _assert_booking_access(db, booking, current_user)
    return _to_booking_detail(booking)


@router.patch("/{booking_id}/cancel", response_model=BookingDetailResponse)
def cancel_booking(
    booking_id: int,
    current_user: User = Depends(require_role("farmer", "admin")),
    db: Session = Depends(get_db),
) -> BookingDetailResponse:
    booking = _get_booking_with_relations(db, booking_id)
    _assert_booking_access(db, booking, current_user)

    transition_booking(db, booking, "cancelled", current_user)
    db.commit()
    db.refresh(booking)
    return _to_booking_detail(booking)


@router.patch("/{booking_id}/reject", response_model=BookingDetailResponse)
def reject_booking(
    booking_id: int,
    payload: BookingRejectRequest,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> BookingDetailResponse:
    booking = _get_booking_with_relations(db, booking_id)
    transition_booking(db, booking, "rejected", admin)
    booking.notes = (
        f"{booking.notes}\nRejection reason: {payload.reason}"
        if booking.notes
        else f"Rejection reason: {payload.reason}"
    )
    db.commit()
    db.refresh(booking)
    return _to_booking_detail(booking)
