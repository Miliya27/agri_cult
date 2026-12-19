from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from fastapi import APIRouter, Depends, Query
from psycopg.types.range import TimestamptzRange
from sqlalchemy import case, cast, func, literal, Numeric, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.errors import APIError
from app.core.security import require_role
from app.models.billing import Invoice, Payment
from app.models.booking import Allocation, Booking
from app.models.farmer import Farmer
from app.models.fleet import Machine, Operator
from app.models.job import FuelLog, Job
from app.models.location import Village
from app.models.maintenance import MaintenanceRecord
from app.models.user import User
from app.schemas.analytics import (
    AnalyticsSummaryResponse,
    DuesByVillageItem,
    DuesByVillageResponse,
    OperatorPaymentItem,
    OperatorPaymentsResponse,
    RevenueByMachineItem,
    RevenueByMachineResponse,
    RevenueTrendItem,
    RevenueTrendResponse,
    UtilisationItem,
    UtilisationResponse,
)
from app.services.billing_service import ZERO, round_money

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary", response_model=AnalyticsSummaryResponse)
def get_analytics_summary(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> AnalyticsSummaryResponse:
    pay_row = db.execute(
        select(
            func.coalesce(func.sum(Payment.amount), ZERO).label("revenue_total"),
            func.coalesce(
                func.sum(case((Payment.method == "cash", Payment.amount), else_=ZERO)),
                ZERO,
            ).label("cash_total"),
            func.coalesce(
                func.sum(case((Payment.method == "upi", Payment.amount), else_=ZERO)),
                ZERO,
            ).label("upi_total"),
        )
    ).one()

    billed_total = round_money(
        db.scalar(select(func.coalesce(func.sum(Invoice.total), ZERO))) or ZERO
    )
    revenue_total = round_money(pay_row.revenue_total)
    outstanding_total = round_money(billed_total - revenue_total)

    jobs_completed = int(
        db.scalar(
            select(func.count(Job.id)).where(Job.status.in_(("completed", "confirmed")))
        )
        or 0
    )
    bookings_pending = int(
        db.scalar(select(func.count(Booking.id)).where(Booking.status == "requested"))
        or 0
    )

    fuel_cost = round_money(
        db.scalar(select(func.coalesce(func.sum(FuelLog.cost), ZERO))) or ZERO
    )
    maintenance_cost = round_money(
        db.scalar(select(func.coalesce(func.sum(MaintenanceRecord.cost), ZERO))) or ZERO
    )
    operator_wages = round_money(
        db.scalar(
            select(func.coalesce(func.sum(Operator.daily_wage), ZERO))
            .select_from(Job)
            .join(Job.allocation)
            .join(Allocation.operator)
            .where(Job.status.in_(("completed", "confirmed")))
        )
        or ZERO
    )
    running_cost_total = round_money(fuel_cost + maintenance_cost + operator_wages)

    return AnalyticsSummaryResponse(
        revenue_total=revenue_total,
        billed_total=billed_total,
        outstanding_total=outstanding_total,
        jobs_completed=jobs_completed,
        bookings_pending=bookings_pending,
        running_cost_total=running_cost_total,
        cash_total=round_money(pay_row.cash_total),
        upi_total=round_money(pay_row.upi_total),
    )


@router.get("/revenue-by-machine", response_model=RevenueByMachineResponse)
def get_revenue_by_machine(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> RevenueByMachineResponse:
    rev_sq = (
        select(
            Allocation.machine_id.label("machine_id"),
            func.coalesce(func.sum(Payment.amount), ZERO).label("revenue"),
        )
        .select_from(Allocation)
        .join(Booking, Booking.id == Allocation.booking_id)
        .join(Invoice, Invoice.booking_id == Booking.id)
        .join(Payment, Payment.invoice_id == Invoice.id)
        .where(Allocation.status == "active")
        .group_by(Allocation.machine_id)
        .subquery()
    )

    jobs_sq = (
        select(
            Allocation.machine_id.label("machine_id"),
            func.count(Job.id).label("jobs"),
            func.coalesce(func.sum(Job.hours_worked), Decimal("0.00")).label("hours"),
        )
        .select_from(Job)
        .join(Allocation, Allocation.id == Job.allocation_id)
        .where(Job.status.in_(("completed", "confirmed")))
        .group_by(Allocation.machine_id)
        .subquery()
    )

    rows = db.execute(
        select(
            Machine.id,
            Machine.name,
            func.coalesce(rev_sq.c.revenue, ZERO).label("revenue"),
            func.coalesce(jobs_sq.c.jobs, 0).label("jobs"),
            func.coalesce(jobs_sq.c.hours, Decimal("0.00")).label("hours"),
        )
        .select_from(Machine)
        .outerjoin(rev_sq, rev_sq.c.machine_id == Machine.id)
        .outerjoin(jobs_sq, jobs_sq.c.machine_id == Machine.id)
        .order_by(func.coalesce(rev_sq.c.revenue, ZERO).desc(), Machine.id)
    ).all()

    return RevenueByMachineResponse(
        items=[
            RevenueByMachineItem(
                machine_id=row.id,
                machine_name=row.name,
                revenue=round_money(row.revenue),
                jobs=int(row.jobs),
                hours=round_money(row.hours),
            )
            for row in rows
        ]
    )


@router.get("/utilisation", response_model=UtilisationResponse)
def get_utilisation(
    from_dt: datetime | None = Query(default=None, alias="from"),
    to_dt: datetime | None = Query(default=None, alias="to"),
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> UtilisationResponse:
    end_dt = to_dt or datetime.now(timezone.utc)
    start_dt = from_dt or (end_dt - timedelta(days=30))
    if end_dt <= start_dt:
        raise APIError(400, "'to' must be after 'from'", "INVALID_DATE_RANGE")

    available_hours = Decimal(
        str((end_dt - start_dt).total_seconds() / 3600.0)
    ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    window = TimestamptzRange(start_dt, end_dt, "[)")
    clamped_seconds = func.extract(
        "epoch",
        func.least(func.upper(Allocation.slot), literal(end_dt))
        - func.greatest(func.lower(Allocation.slot), literal(start_dt)),
    )
    booked_sq = (
        select(
            Allocation.machine_id.label("machine_id"),
            func.coalesce(
                func.sum(cast(clamped_seconds / 3600.0, Numeric(12, 2))),
                ZERO,
            ).label("booked_hours"),
        )
        .where(Allocation.status == "active", Allocation.slot.overlaps(window))
        .group_by(Allocation.machine_id)
        .subquery()
    )

    rows = db.execute(
        select(
            Machine.id,
            Machine.name,
            func.coalesce(booked_sq.c.booked_hours, ZERO).label("booked_hours"),
        )
        .select_from(Machine)
        .outerjoin(booked_sq, booked_sq.c.machine_id == Machine.id)
        .order_by(Machine.id)
    ).all()

    items: list[UtilisationItem] = []
    for row in rows:
        booked = round_money(row.booked_hours)
        pct = (
            round_money((booked / available_hours) * Decimal("100"))
            if available_hours > ZERO
            else ZERO
        )
        items.append(
            UtilisationItem(
                machine_id=row.id,
                machine_name=row.name,
                booked_hours=booked,
                available_hours=available_hours,
                utilisation_percent=pct,
            )
        )
    return UtilisationResponse(items=items)


@router.get("/dues-by-village", response_model=DuesByVillageResponse)
def get_dues_by_village(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> DuesByVillageResponse:
    billed_sq = (
        select(
            Farmer.village_id.label("village_id"),
            func.coalesce(func.sum(Invoice.total), ZERO).label("billed"),
            func.count(func.distinct(Farmer.id)).label("farmers_count"),
        )
        .select_from(Invoice)
        .join(Farmer, Farmer.id == Invoice.farmer_id)
        .group_by(Farmer.village_id)
        .subquery()
    )

    paid_sq = (
        select(
            Farmer.village_id.label("village_id"),
            func.coalesce(func.sum(Payment.amount), ZERO).label("paid"),
        )
        .select_from(Payment)
        .join(Invoice, Invoice.id == Payment.invoice_id)
        .join(Farmer, Farmer.id == Invoice.farmer_id)
        .group_by(Farmer.village_id)
        .subquery()
    )

    outstanding_expr = func.coalesce(billed_sq.c.billed, ZERO) - func.coalesce(
        paid_sq.c.paid, ZERO
    )
    rows = db.execute(
        select(
            Village.id,
            Village.name,
            outstanding_expr.label("outstanding"),
            func.coalesce(billed_sq.c.farmers_count, 0).label("farmers_count"),
        )
        .select_from(Village)
        .outerjoin(billed_sq, billed_sq.c.village_id == Village.id)
        .outerjoin(paid_sq, paid_sq.c.village_id == Village.id)
        .where(outstanding_expr > ZERO)
        .order_by(outstanding_expr.desc(), Village.id)
    ).all()

    return DuesByVillageResponse(
        items=[
            DuesByVillageItem(
                village_id=row.id,
                village_name=row.name,
                outstanding=round_money(row.outstanding),
                farmers_count=int(row.farmers_count),
            )
            for row in rows
        ]
    )


@router.get("/revenue-trend", response_model=RevenueTrendResponse)
def get_revenue_trend(
    group: Literal["day", "week"] = Query(default="day"),
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> RevenueTrendResponse:
    bucket = func.date_trunc(group, Payment.paid_at).label("period")
    rows = db.execute(
        select(
            bucket,
            func.coalesce(func.sum(Payment.amount), ZERO).label("revenue"),
        )
        .group_by(bucket)
        .order_by(bucket)
    ).all()

    return RevenueTrendResponse(
        group=group,
        items=[
            RevenueTrendItem(period=row.period, revenue=round_money(row.revenue))
            for row in rows
        ],
    )


@router.get("/operator-payments", response_model=OperatorPaymentsResponse)
def get_operator_payments(
    _admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
) -> OperatorPaymentsResponse:
    jobs_sq = (
        select(
            Allocation.operator_id.label("operator_id"),
            func.count(Job.id).label("jobs"),
            func.coalesce(func.sum(Job.hours_worked), Decimal("0.00")).label("hours"),
        )
        .select_from(Job)
        .join(Allocation, Allocation.id == Job.allocation_id)
        .where(
            Allocation.operator_id.is_not(None),
            Job.status.in_(("completed", "confirmed")),
        )
        .group_by(Allocation.operator_id)
        .subquery()
    )

    rows = db.execute(
        select(
            Operator.id,
            User.name,
            Operator.daily_wage,
            func.coalesce(jobs_sq.c.jobs, 0).label("jobs"),
            func.coalesce(jobs_sq.c.hours, Decimal("0.00")).label("hours"),
        )
        .select_from(Operator)
        .join(User, User.id == Operator.user_id)
        .outerjoin(jobs_sq, jobs_sq.c.operator_id == Operator.id)
        .order_by(Operator.id)
    ).all()

    return OperatorPaymentsResponse(
        items=[
            OperatorPaymentItem(
                operator_id=row.id,
                operator_name=row.name,
                jobs=int(row.jobs),
                hours=round_money(row.hours),
                daily_wage=round_money(row.daily_wage),
                estimated_pay=round_money(Decimal(int(row.jobs)) * row.daily_wage),
            )
            for row in rows
        ]
    )
