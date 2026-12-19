from __future__ import annotations

from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

if TYPE_CHECKING:
    from app.models.farmer import Farmer, Field
    from app.models.fleet import Machine, Operator


class Village(Base):
    __tablename__ = "villages"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    latitude: Mapped[Decimal] = mapped_column(Numeric(9, 6), nullable=False)
    longitude: Mapped[Decimal] = mapped_column(Numeric(9, 6), nullable=False)

    farmers: Mapped[list[Farmer]] = relationship(back_populates="village")
    fields: Mapped[list[Field]] = relationship(back_populates="village")
    operators: Mapped[list[Operator]] = relationship(back_populates="home_village")
    machines: Mapped[list[Machine]] = relationship(back_populates="home_village")
    distances_from: Mapped[list[VillageDistance]] = relationship(
        back_populates="from_village",
        foreign_keys="VillageDistance.from_village_id",
    )
    distances_to: Mapped[list[VillageDistance]] = relationship(
        back_populates="to_village",
        foreign_keys="VillageDistance.to_village_id",
    )


class VillageDistance(Base):
    __tablename__ = "village_distances"
    __table_args__ = (
        CheckConstraint("travel_minutes >= 0", name="ck_village_distances_travel_minutes"),
    )

    from_village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), primary_key=True)
    to_village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), primary_key=True)
    travel_minutes: Mapped[int] = mapped_column(Integer, nullable=False)

    from_village: Mapped[Village] = relationship(
        back_populates="distances_from",
        foreign_keys=[from_village_id],
    )
    to_village: Mapped[Village] = relationship(
        back_populates="distances_to",
        foreign_keys=[to_village_id],
    )


class GroupRate(Base):
    __tablename__ = "group_rates"
    __table_args__ = (
        CheckConstraint(
            "discount_percent >= 0 AND discount_percent <= 100",
            name="ck_group_rates_discount_percent",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    discount_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)

    farmers: Mapped[list[Farmer]] = relationship(back_populates="group_rate")
