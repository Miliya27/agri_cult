from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

if TYPE_CHECKING:
    from app.models.billing import Invoice, ToolRental
    from app.models.booking import Booking
    from app.models.location import GroupRate, Village
    from app.models.user import User


class Farmer(Base):
    __tablename__ = "farmers"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, nullable=False)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), nullable=False)
    group_rate_id: Mapped[int | None] = mapped_column(ForeignKey("group_rates.id"), nullable=True)
    address_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    user: Mapped[User] = relationship(back_populates="farmer")
    village: Mapped[Village] = relationship(back_populates="farmers")
    group_rate: Mapped[GroupRate | None] = relationship(back_populates="farmers")
    fields: Mapped[list[Field]] = relationship(back_populates="farmer")
    bookings: Mapped[list[Booking]] = relationship(back_populates="farmer")
    invoices: Mapped[list[Invoice]] = relationship(back_populates="farmer")
    tool_rentals: Mapped[list[ToolRental]] = relationship(back_populates="farmer")


class Field(Base):
    __tablename__ = "fields"
    __table_args__ = (CheckConstraint("area_acres > 0", name="ck_fields_area_acres"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"), nullable=False)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    area_acres: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    crop_type: Mapped[str | None] = mapped_column(String(60), nullable=True)
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)

    farmer: Mapped[Farmer] = relationship(back_populates="fields")
    village: Mapped[Village] = relationship(back_populates="fields")
    bookings: Mapped[list[Booking]] = relationship(back_populates="field")
