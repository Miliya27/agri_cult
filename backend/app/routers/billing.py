from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.db import get_db
from app.core.errors import APIError
from app.core.security import require_role
from app.models.billing import Invoice, Payment, ToolRental
from app.models.booking import Booking
from app.models.farmer import Farmer
from app.models.fleet import Machine
from app.models.user import User
from app.schemas.billing import InvoiceDetailOut, InvoiceSummaryOut, PaymentOut
from app.schemas.common import PaginatedResponse
from app.services.billing_service import ZERO, round_money

router = APIRouter(prefix="/invoices", tags=["billing"])


def _invoice_eager_options(*, include_payment_recorders: bool) -> tuple[object, ...]:
    payment_opt = (
        selectinload(Invoice.payments).joinedload(Payment.recorder)
        if include_payment_recorders
        else selectinload(Invoice.payments)
    )
    return (
        payment_opt,
        joinedload(Invoice.farmer).joinedload(Farmer.user),
        joinedload(Invoice.booking).joinedload(Booking.machine_type),
        joinedload(Invoice.tool_rental).joinedload(ToolRental.machine).joinedload(Machine.machine_type),
    )


def _to_payment_out(payment: Payment) -> PaymentOut:
    return PaymentOut(
        id=payment.id,
        invoice_id=payment.invoice_id,
        amount=payment.amount,
        method=payment.method,
        reference=payment.reference,
        paid_at=payment.paid_at,
        recorded_by=payment.recorded_by,
        recorded_by_name=payment.recorder.name,
    )


def _to_invoice_summary(invoice: Invoice) -> InvoiceSummaryOut:
    paid = round_money(sum((p.amount for p in invoice.payments), ZERO))
    balance = round_money(invoice.total - paid)
    machine_type_name: str | None = None
    if invoice.booking is not None:
        machine_type_name = invoice.booking.machine_type.name
    elif invoice.tool_rental is not None:
        machine_type_name = invoice.tool_rental.machine.machine_type.name

    return InvoiceSummaryOut(
        id=invoice.id,
        booking_id=invoice.booking_id,
        tool_rental_id=invoice.tool_rental_id,
        farmer_id=invoice.farmer_id,
        farmer_name=invoice.farmer.user.name,
        machine_type_name=machine_type_name,
        quantity=invoice.quantity,
        unit=invoice.unit,
        rate=invoice.rate,
        subtotal=invoice.subtotal,
        discount=invoice.discount,
        extra_charges=invoice.extra_charges,
        total=invoice.total,
        paid=paid,
        balance=balance,
        status=invoice.status,
        issued_at=invoice.issued_at,
    )


@router.get("", response_model=PaginatedResponse[InvoiceSummaryOut])
def list_invoices(
    invoice_status: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_role("farmer", "admin")),
    db: Session = Depends(get_db),
) -> PaginatedResponse[InvoiceSummaryOut]:
    stmt = select(Invoice).options(*_invoice_eager_options(include_payment_recorders=False))
    count_stmt = select(func.count()).select_from(Invoice)

    if current_user.role == "farmer":
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
        if farmer is None:
            return PaginatedResponse(items=[], total=0)
        stmt = stmt.where(Invoice.farmer_id == farmer.id)
        count_stmt = count_stmt.where(Invoice.farmer_id == farmer.id)

    if invoice_status is not None:
        stmt = stmt.where(Invoice.status == invoice_status)
        count_stmt = count_stmt.where(Invoice.status == invoice_status)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(stmt.order_by(Invoice.id.desc()).limit(limit).offset(offset)).all()
    return PaginatedResponse(
        items=[_to_invoice_summary(row) for row in rows],
        total=total,
    )


@router.get("/{invoice_id}", response_model=InvoiceDetailOut)
def get_invoice(
    invoice_id: int,
    current_user: User = Depends(require_role("farmer", "admin")),
    db: Session = Depends(get_db),
) -> InvoiceDetailOut:
    invoice = db.scalar(
        select(Invoice)
        .options(*_invoice_eager_options(include_payment_recorders=True))
        .where(Invoice.id == invoice_id)
    )
    if invoice is None:
        raise APIError(404, "Invoice not found", "INVOICE_NOT_FOUND")

    if current_user.role == "farmer":
        farmer = db.scalar(select(Farmer).where(Farmer.user_id == current_user.id))
        if farmer is None or invoice.farmer_id != farmer.id:
            raise APIError(403, "Not authorized to access this invoice", "FORBIDDEN")

    summary = _to_invoice_summary(invoice)
    payments = sorted(invoice.payments, key=lambda p: (p.paid_at, p.id))
    return InvoiceDetailOut(
        **summary.model_dump(),
        payments=[_to_payment_out(p) for p in payments],
    )
