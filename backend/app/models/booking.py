from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import TSTZRANGE
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

if TYPE_CHECKING:
    from app.models.billing import Invoice
    from app.models.farmer import Farmer, Field
    from app.models.fleet import Machine, MachineType, Operator
    from app.models.job import Job


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("priority BETWEEN 1 AND 3", name="ck_bookings_priority"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"), nullable=False)
    field_id: Mapped[int] = mapped_column(ForeignKey("fields.id"), nullable=False)
    machine_type_id: Mapped[int] = mapped_column(ForeignKey("machine_types.id"), nullable=False)
    requested_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    estimated_duration_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    priority: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=2, server_default=text("2")
    )
    # Allowed status values/transitions are owned by transition_booking() (schema section 2.4 missing).
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="requested", server_default="requested"
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    farmer: Mapped[Farmer] = relationship(back_populates="bookings")
    field: Mapped[Field] = relationship(back_populates="bookings")
    machine_type: Mapped[MachineType] = relationship(back_populates="bookings")
    allocations: Mapped[list[Allocation]] = relationship(back_populates="booking")
    job: Mapped[Job | None] = relationship(back_populates="booking", uselist=False)
    invoice: Mapped[Invoice | None] = relationship(back_populates="booking", uselist=False)


class Allocation(Base):
    __tablename__ = "allocations"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'released')", name="ck_allocations_status"),
        # Partial unique index allows keeping released history while enforcing one active allocation.
        Index(
            "uq_allocations_active_booking",
            "booking_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
        ),
    )
    # GiST exclusion constraints (no_machine_overlap, no_operator_overlap) and btree_gist
    # are added in the initial Alembic migration via op.execute(...) per docs/SCHEMA.md 3.6.

    id: Mapped[int] = mapped_column(primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), nullable=False)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"), nullable=False)
    operator_id: Mapped[int | None] = mapped_column(ForeignKey("operators.id"), nullable=True)
    slot: Mapped[Any] = mapped_column(TSTZRANGE, nullable=False)
    travel_buffer_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    score: Mapped[Decimal | None] = mapped_column(Numeric(8, 2), nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="active", server_default="active"
    )

    booking: Mapped[Booking] = relationship(back_populates="allocations")
    machine: Mapped[Machine] = relationship(back_populates="allocations")
    operator: Mapped[Operator | None] = relationship(back_populates="allocations")
    job: Mapped[Job | None] = relationship(back_populates="allocation", uselist=False)
