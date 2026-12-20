from __future__ import annotations

from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Integer, Numeric, String, Text, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

if TYPE_CHECKING:
    from app.models.billing import ToolRental
    from app.models.booking import Allocation, Booking
    from app.models.job import FuelLog
    from app.models.location import Village
    from app.models.maintenance import MaintenanceRecord
    from app.models.user import User


class Operator(Base):
    __tablename__ = "operators"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, nullable=False)
    home_village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), nullable=False)
    skills: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, default=list, server_default=text("'{}'")
    )
    daily_wage: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    is_available: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )

    user: Mapped[User] = relationship(back_populates="operator")
    home_village: Mapped[Village] = relationship(back_populates="operators")
    allocations: Mapped[list[Allocation]] = relationship(back_populates="operator")


class MachineType(Base):
    __tablename__ = "machine_types"
    __table_args__ = (
        CheckConstraint(
            "billing_unit IN ('hour', 'acre', 'day')",
            name="ck_machine_types_billing_unit",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    billing_unit: Mapped[str] = mapped_column(String(10), nullable=False)
    rate: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    deposit: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False, default=Decimal("0.00"), server_default=text("0")
    )
    service_interval_hours: Mapped[int | None] = mapped_column(Integer, nullable=True)
    needs_operator: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    is_assumed_rate: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )

    machines: Mapped[list[Machine]] = relationship(back_populates="machine_type")
    bookings: Mapped[list[Booking]] = relationship(back_populates="machine_type")


class Machine(Base):
    __tablename__ = "machines"
    __table_args__ = (
        CheckConstraint(
            "status IN ('available', 'maintenance', 'broken', 'retired')",
            name="ck_machines_status",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    machine_type_id: Mapped[int] = mapped_column(ForeignKey("machine_types.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    registration: Mapped[str | None] = mapped_column(String(60), nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="available", server_default="available"
    )
    engine_hours: Mapped[Decimal] = mapped_column(
        Numeric(10, 1), nullable=False, default=Decimal("0.0"), server_default=text("0")
    )
    last_service_hours: Mapped[Decimal] = mapped_column(
        Numeric(10, 1), nullable=False, default=Decimal("0.0"), server_default=text("0")
    )
    home_village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), nullable=False)

    machine_type: Mapped[MachineType] = relationship(back_populates="machines")
    home_village: Mapped[Village] = relationship(back_populates="machines")
    allocations: Mapped[list[Allocation]] = relationship(back_populates="machine")
    fuel_logs: Mapped[list[FuelLog]] = relationship(back_populates="machine")
    tool_rentals: Mapped[list[ToolRental]] = relationship(back_populates="machine")
    maintenance_records: Mapped[list[MaintenanceRecord]] = relationship(back_populates="machine")
