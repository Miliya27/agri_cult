from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.errors import APIError
from app.models.billing import Invoice, ToolRental
from app.models.farmer import Farmer
from app.models.fleet import Machine
from app.services.billing_service import ZERO, round_money

LATE_FEE_PER_DAY = Decimal("300.00")


def issue_tool_rental(
    db: Session,
    *,
    farmer_id: int,
    machine_id: int,
    due_at: datetime,
    deposit_paid: Decimal,
) -> ToolRental:
    farmer = db.get(Farmer, farmer_id)
    if farmer is None:
        raise APIError(404, "Farmer not found", "FARMER_NOT_FOUND")

    machine = db.scalar(
        select(Machine)
        .options(joinedload(Machine.machine_type))
        .where(Machine.id == machine_id)
    )
    if machine is None:
        raise APIError(404, "Machine not found", "MACHINE_NOT_FOUND")
    if machine.machine_type.code != "small_tool":
        raise APIError(400, "Machine is not a small tool", "NOT_A_SMALL_TOOL")
    if machine.status != "available":
        raise APIError(409, f"Tool is currently {machine.status}", "MACHINE_UNAVAILABLE")

    active_rental = db.scalar(
        select(ToolRental.id).where(
            ToolRental.machine_id == machine.id,
            ToolRental.returned_at.is_(None),
        )
    )
    if active_rental is not None:
        raise APIError(409, "Tool is already rented out", "TOOL_ALREADY_RENTED")

    rental = ToolRental(
        farmer_id=farmer.id,
        machine_id=machine.id,
        due_at=due_at,
        deposit_paid=round_money(deposit_paid),
        damage_charge=ZERO,
        late_fee=ZERO,
    )
    db.add(rental)
    db.commit()
    db.refresh(rental)
    return rental


def return_tool_rental(
    db: Session,
    *,
    rental_id: int,
    condition_on_return: str,
    damage_charge: Decimal,
    returned_at: datetime | None = None,
) -> tuple[ToolRental, Decimal, Invoice | None]:
    rental = db.scalar(
        select(ToolRental)
        .options(joinedload(ToolRental.invoice))
        .where(ToolRental.id == rental_id)
    )
    if rental is None:
        raise APIError(404, "Tool rental not found", "TOOL_RENTAL_NOT_FOUND")
    if rental.returned_at is not None:
        raise APIError(409, "Tool rental already returned", "ALREADY_RETURNED")

    ret_ts = returned_at or datetime.now(timezone.utc)
    if ret_ts > rental.due_at:
        days_late = int((ret_ts - rental.due_at).total_seconds() // 86400)
    else:
        days_late = 0

    late_fee = round_money(Decimal(days_late) * LATE_FEE_PER_DAY)
    dmg = round_money(damage_charge)
    total_charges = round_money(dmg + late_fee)
    refund = max(ZERO, round_money(rental.deposit_paid - total_charges))
    extra_owed = max(ZERO, round_money(total_charges - rental.deposit_paid))

    rental.returned_at = ret_ts
    rental.condition_on_return = condition_on_return
    rental.damage_charge = dmg
    rental.late_fee = late_fee
    rental.refund_amount = refund

    invoice: Invoice | None = None
    if extra_owed > ZERO:
        invoice = Invoice(
            tool_rental_id=rental.id,
            farmer_id=rental.farmer_id,
            quantity=Decimal("1.00"),
            unit="day",
            rate=extra_owed,
            subtotal=extra_owed,
            discount=ZERO,
            extra_charges=extra_owed,
            total=extra_owed,
            status="unpaid",
        )
        db.add(invoice)

    db.commit()
    db.refresh(rental)
    if invoice is not None:
        db.refresh(invoice)
    return rental, extra_owed, invoice
