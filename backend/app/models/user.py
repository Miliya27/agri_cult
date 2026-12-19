from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

if TYPE_CHECKING:
    from app.models.billing import Payment
    from app.models.farmer import Farmer
    from app.models.fleet import Operator
    from app.models.maintenance import MaintenanceRecord, Notification


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('farmer', 'operator', 'admin')", name="ck_users_role"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone: Mapped[str] = mapped_column(String(15), unique=True, nullable=False)
    email: Mapped[str | None] = mapped_column(String(160), unique=True, nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(10), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    farmer: Mapped[Farmer | None] = relationship(back_populates="user", uselist=False)
    operator: Mapped[Operator | None] = relationship(back_populates="user", uselist=False)
    recorded_payments: Mapped[list[Payment]] = relationship(back_populates="recorder")
    reported_maintenance_records: Mapped[list[MaintenanceRecord]] = relationship(
        back_populates="reporter"
    )
    notifications: Mapped[list[Notification]] = relationship(back_populates="user")
