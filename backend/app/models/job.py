from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

if TYPE_CHECKING:
    from app.models.booking import Allocation, Booking
    from app.models.fleet import Machine


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('assigned', 'in_progress', 'completed', 'confirmed', 'disputed')",
            name="ck_jobs_status",
        ),
        CheckConstraint(
            "end_meter IS NULL OR start_meter IS NULL OR end_meter >= start_meter",
            name="ck_jobs_end_meter_gte_start_meter",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), unique=True, nullable=False)
    allocation_id: Mapped[int] = mapped_column(ForeignKey("allocations.id"), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="assigned", server_default="assigned"
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    start_meter: Mapped[Decimal | None] = mapped_column(Numeric(10, 1), nullable=True)
    end_meter: Mapped[Decimal | None] = mapped_column(Numeric(10, 1), nullable=True)
    area_acres: Mapped[Decimal | None] = mapped_column(Numeric(8, 2), nullable=True)
    hours_worked: Mapped[Decimal | None] = mapped_column(Numeric(6, 2), nullable=True)
    farmer_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    booking: Mapped[Booking] = relationship(back_populates="job")
    allocation: Mapped[Allocation] = relationship(back_populates="job")
    photos: Mapped[list[JobPhoto]] = relationship(back_populates="job")
    fuel_logs: Mapped[list[FuelLog]] = relationship(back_populates="job")


class JobPhoto(Base):
    __tablename__ = "job_photos"
    __table_args__ = (
        CheckConstraint("kind IN ('start', 'completion')", name="ck_job_photos_kind"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    job: Mapped[Job] = relationship(back_populates="photos")


class FuelLog(Base):
    __tablename__ = "fuel_logs"
    __table_args__ = (CheckConstraint("litres > 0", name="ck_fuel_logs_litres"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"), nullable=False)
    job_id: Mapped[int | None] = mapped_column(ForeignKey("jobs.id"), nullable=True)
    litres: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False)
    cost: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    logged_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    machine: Mapped[Machine] = relationship(back_populates="fuel_logs")
    job: Mapped[Job | None] = relationship(back_populates="fuel_logs")
