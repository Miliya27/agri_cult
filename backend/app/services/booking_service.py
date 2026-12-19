from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import APIError
from app.models.booking import Allocation, Booking
from app.models.user import User

TWO_PLACES = Decimal("0.01")

ALLOWED_TRANSITIONS: dict[str, frozenset[str]] = {
    "requested": frozenset({"allocated", "rejected", "cancelled"}),
    "allocated": frozenset({"in_progress", "cancelled", "requested"}),
    "in_progress": frozenset({"completed"}),
    "completed": frozenset({"billed"}),
    "billed": frozenset({"closed"}),
    "rejected": frozenset(),
    "cancelled": frozenset(),
    "closed": frozenset(),
}


def compute_estimated_cost(estimated_quantity: Decimal, rate: Decimal) -> Decimal:
    return (estimated_quantity * rate).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def transition_booking(
    db: Session,
    booking: Booking,
    new_status: str,
    actor: User,
) -> Booking:
    allowed = ALLOWED_TRANSITIONS.get(booking.status, frozenset())
    if new_status not in allowed:
        raise APIError(
            409,
            f"Cannot transition booking from '{booking.status}' to '{new_status}'",
            "INVALID_TRANSITION",
        )

    previous_status = booking.status
    booking.status = new_status

    # Release any active allocation when cancelling, rejecting, or reverting to requested.
    if previous_status == "allocated" and new_status in {"cancelled", "rejected", "requested"}:
        active_allocations = db.scalars(
            select(Allocation).where(
                Allocation.booking_id == booking.id,
                Allocation.status == "active",
            )
        ).all()
        for allocation in active_allocations:
            allocation.status = "released"

    db.flush()
    return booking
