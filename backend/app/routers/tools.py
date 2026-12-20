from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.db import get_db
from app.core.security import require_role
from app.models.billing import ToolRental
from app.models.farmer import Farmer
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.tool_rental import (
    ToolRentalCreateRequest,
    ToolRentalResponse,
    ToolRentalReturnRequest,
)
from app.services.billing_service import ZERO, round_money
from app.services.tool_rental_service import issue_tool_rental, return_tool_rental

router = APIRouter(prefix="/tool-rentals", tags=["tool-rentals"])


def _tool_rental_eager_options() -> tuple[object, ...]:
    return (
        joinedload(ToolRental.invoice),
        joinedload(ToolRental.machine),
        joinedload(ToolRental.farmer).joinedload(Farmer.user),
    )


def _to_tool_rental_response(
    rental: ToolRental,
    extra_owed: Decimal | None = None,
    invoice_id: int | None = None,
) -> ToolRentalResponse:
    if extra_owed is None:
        if rental.returned_at is not None:
            total_charges = round_money(rental.damage_charge + rental.late_fee)
            computed_extra = max(ZERO, round_money(total_charges - rental.deposit_paid))
        else:
            computed_extra = ZERO
    else:
        computed_extra = extra_owed

    resolved_invoice_id = invoice_id if invoice_id is not None else (
        rental.invoice.id if rental.invoice is not None else None
    )
    return ToolRentalResponse(
        id=rental.id,
        farmer_id=rental.farmer_id,
        farmer_name=rental.farmer.user.name,
        machine_id=rental.machine_id,
        machine_name=rental.machine.name,
        issued_at=rental.issued_at,
        due_at=rental.due_at,
        returned_at=rental.returned_at,
        deposit_paid=rental.deposit_paid,
        condition_on_return=rental.condition_on_return,
        damage_charge=rental.damage_charge,
        late_fee=rental.late_fee,
        refund_amount=rental.refund_amount,
        extra_owed=computed_extra,
        invoice_id=resolved_invoice_id,
    )


@router.post("", response_model=ToolRentalResponse, status_code=status.HTTP_201_CREATED)
def issue_tool_rental_endpoint(
    payload: ToolRentalCreateRequest,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> ToolRentalResponse:
    rental = issue_tool_rental(
        db,
        farmer_id=payload.farmer_id,
        machine_id=payload.machine_id,
        due_at=payload.due_at,
        deposit_paid=payload.deposit_paid,
    )
    loaded = db.scalar(
        select(ToolRental).options(*_tool_rental_eager_options()).where(ToolRental.id == rental.id)
    )
    assert loaded is not None
    return _to_tool_rental_response(loaded)


@router.post("/{rental_id}/return", response_model=ToolRentalResponse)
def return_tool_rental_endpoint(
    rental_id: int,
    payload: ToolRentalReturnRequest,
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> ToolRentalResponse:
    rental, extra_owed, invoice = return_tool_rental(
        db,
        rental_id=rental_id,
        condition_on_return=payload.condition_on_return,
        damage_charge=payload.damage_charge,
        returned_at=payload.returned_at,
    )
    loaded = db.scalar(
        select(ToolRental).options(*_tool_rental_eager_options()).where(ToolRental.id == rental.id)
    )
    assert loaded is not None
    return _to_tool_rental_response(
        loaded,
        extra_owed=extra_owed,
        invoice_id=invoice.id if invoice is not None else None,
    )


@router.get("", response_model=PaginatedResponse[ToolRentalResponse])
def list_tool_rentals(
    overdue: bool | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ToolRentalResponse]:
    stmt = select(ToolRental).options(*_tool_rental_eager_options())
    count_stmt = select(func.count()).select_from(ToolRental)

    if overdue is True:
        now_utc = datetime.now(timezone.utc)
        overdue_filter = (ToolRental.returned_at.is_(None)) & (ToolRental.due_at < now_utc)
        stmt = stmt.where(overdue_filter)
        count_stmt = count_stmt.where(overdue_filter)
    elif overdue is False:
        now_utc = datetime.now(timezone.utc)
        not_overdue = ToolRental.returned_at.is_not(None) | (ToolRental.due_at >= now_utc)
        stmt = stmt.where(not_overdue)
        count_stmt = count_stmt.where(not_overdue)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(stmt.order_by(ToolRental.id.desc()).limit(limit).offset(offset)).all()
    return PaginatedResponse(
        items=[_to_tool_rental_response(row) for row in rows],
        total=total,
    )
