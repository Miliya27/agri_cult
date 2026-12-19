from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.errors import APIError
from app.models.billing import Invoice, Payment
from app.models.booking import Booking
from app.models.farmer import Farmer
from app.models.job import Job
from app.models.user import User
from app.services.booking_service import transition_booking

TWO_PLACES = Decimal("0.01")
ZERO = Decimal("0.00")


def round_money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def compute_invoice_amounts(
    *,
    quantity: Decimal,
    rate: Decimal,
    discount_percent: Decimal | None = None,
    extra_charges: Decimal = ZERO,
) -> tuple[Decimal, Decimal, Decimal]:
    subtotal = round_money(quantity * rate)
    discount = (
        round_money(subtotal * discount_percent / Decimal("100"))
        if discount_percent is not None and discount_percent > ZERO
        else ZERO
    )
    total = round_money(subtotal - discount + extra_charges)
    return subtotal, discount, total


def generate_invoice(
    db: Session,
    job: Job,
    actor: User | None = None,
) -> Invoice:
    existing = db.scalar(select(Invoice).where(Invoice.booking_id == job.booking_id))
    if existing is not None:
        return existing

    booking = db.scalar(
        select(Booking)
        .options(
            joinedload(Booking.machine_type),
            joinedload(Booking.farmer).joinedload(Farmer.group_rate),
        )
        .where(Booking.id == job.booking_id)
    )
    if booking is None:
        raise APIError(404, "Booking not found", "BOOKING_NOT_FOUND")

    unit = booking.machine_type.billing_unit
    quantity = job.hours_worked if unit == "hour" else job.area_acres
    if quantity is None:
        quantity = booking.estimated_quantity
    if quantity is None:
        raise APIError(400, "Job measurement quantity is missing", "MISSING_MEASUREMENT")

    discount_percent = (
        booking.farmer.group_rate.discount_percent
        if booking.farmer.group_rate is not None
        else None
    )
    subtotal, discount, total = compute_invoice_amounts(
        quantity=quantity,
        rate=booking.machine_type.rate,
        discount_percent=discount_percent,
    )

    invoice = Invoice(
        booking_id=booking.id,
        farmer_id=booking.farmer_id,
        quantity=quantity,
        unit=unit,
        rate=round_money(booking.machine_type.rate),
        subtotal=subtotal,
        discount=discount,
        extra_charges=ZERO,
        total=total,
        status="unpaid",
    )
    db.add(invoice)

    if booking.status == "completed":
        transition_actor = actor if actor is not None else booking.farmer.user
        transition_booking(db, booking, "billed", transition_actor)

    db.flush()
    return invoice


def record_payment(
    db: Session,
    *,
    invoice_id: int,
    amount: Decimal,
    method: str,
    reference: str | None,
    actor: User,
) -> tuple[Payment, Invoice, Decimal, Decimal]:
    if amount <= ZERO:
        raise APIError(422, "Payment amount must be greater than 0", "INVALID_AMOUNT")
    if method not in {"cash", "upi"}:
        raise APIError(422, "Payment method must be 'cash' or 'upi'", "INVALID_PAYMENT_METHOD")

    invoice = db.scalar(
        select(Invoice)
        .where(Invoice.id == invoice_id)
        .with_for_update()
    )
    if invoice is None:
        raise APIError(404, "Invoice not found", "INVOICE_NOT_FOUND")

    current_paid = round_money(
        db.scalar(
            select(func.coalesce(func.sum(Payment.amount), ZERO)).where(
                Payment.invoice_id == invoice.id
            )
        )
        or ZERO
    )
    current_balance = round_money(invoice.total - current_paid)
    payment_amount = round_money(amount)

    if payment_amount > current_balance:
        raise APIError(
            409,
            f"Payment amount {payment_amount} exceeds outstanding balance {current_balance}",
            "OVERPAYMENT",
        )

    payment = Payment(
        invoice_id=invoice.id,
        amount=payment_amount,
        method=method,
        reference=reference,
        recorded_by=actor.id,
    )
    db.add(payment)

    new_paid = round_money(current_paid + payment_amount)
    new_balance = round_money(invoice.total - new_paid)
    invoice.status = "paid" if new_balance == ZERO else "partial"

    if (
        invoice.status == "paid"
        and invoice.booking is not None
        and invoice.booking.status == "billed"
    ):
        transition_booking(db, invoice.booking, "closed", actor)

    db.commit()
    db.refresh(payment)
    db.refresh(invoice)
    return payment, invoice, new_paid, new_balance
