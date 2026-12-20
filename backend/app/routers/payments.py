from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.db import get_db
from app.core.security import require_role
from app.models.billing import Invoice, Payment
from app.models.farmer import Farmer
from app.models.user import User
from app.schemas.billing import PaymentCreateRequest, PaymentCreateResponse, PaymentOut
from app.schemas.common import PaginatedResponse
from app.services.billing_service import record_payment

router = APIRouter(tags=["payments"])


@router.post(
    "/invoices/{invoice_id}/payments",
    response_model=PaymentCreateResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_payment(
    invoice_id: int,
    payload: PaymentCreateRequest,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> PaymentCreateResponse:
    payment, invoice, paid, balance = record_payment(
        db,
        invoice_id=invoice_id,
        amount=payload.amount,
        method=payload.method,
        reference=payload.reference,
        actor=admin,
    )
    return PaymentCreateResponse(
        payment_id=payment.id,
        invoice_id=invoice.id,
        total=invoice.total,
        paid=paid,
        balance=balance,
        invoice_status=invoice.status,
    )


@router.get("/payments", response_model=PaginatedResponse[PaymentOut])
def list_payments(
    village_id: int | None = Query(default=None, gt=0),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_role("farmer", "admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[PaymentOut]:
    stmt = (
        select(Payment)
        .join(Payment.invoice)
        .join(Invoice.farmer)
        .options(joinedload(Payment.recorder))
    )
    count_stmt = select(func.count()).select_from(Payment).join(Payment.invoice).join(Invoice.farmer)

    if current_user.role == "farmer":
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
        if farmer is None:
            return PaginatedResponse(items=[], total=0)
        stmt = stmt.where(Invoice.farmer_id == farmer.id)
        count_stmt = count_stmt.where(Invoice.farmer_id == farmer.id)

    if village_id is not None:
        stmt = stmt.where(Farmer.village_id == village_id)
        count_stmt = count_stmt.where(Farmer.village_id == village_id)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(stmt.order_by(Payment.paid_at.desc(), Payment.id.desc()).limit(limit).offset(offset)).all()
    return PaginatedResponse(
        items=[
            PaymentOut(
                id=row.id,
                invoice_id=row.invoice_id,
                amount=row.amount,
                method=row.method,
                reference=row.reference,
                paid_at=row.paid_at,
                recorded_by=row.recorded_by,
                recorded_by_name=row.recorder.name,
            )
            for row in rows
        ],
        total=total,
    )
