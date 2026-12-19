from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel


class AnalyticsSummaryResponse(BaseModel):
    revenue_total: Decimal
    billed_total: Decimal
    outstanding_total: Decimal
    jobs_completed: int
    bookings_pending: int
    running_cost_total: Decimal
    cash_total: Decimal
    upi_total: Decimal


class RevenueByMachineItem(BaseModel):
    machine_id: int
    machine_name: str
    revenue: Decimal
    jobs: int
    hours: Decimal


class RevenueByMachineResponse(BaseModel):
    items: list[RevenueByMachineItem]


class UtilisationItem(BaseModel):
    machine_id: int
    machine_name: str
    booked_hours: Decimal
    available_hours: Decimal
    utilisation_percent: Decimal


class UtilisationResponse(BaseModel):
    items: list[UtilisationItem]


class DuesByVillageItem(BaseModel):
    village_id: int
    village_name: str
    outstanding: Decimal
    farmers_count: int


class DuesByVillageResponse(BaseModel):
    items: list[DuesByVillageItem]


class RevenueTrendItem(BaseModel):
    period: datetime
    revenue: Decimal


class RevenueTrendResponse(BaseModel):
    group: str
    items: list[RevenueTrendItem]


class OperatorPaymentItem(BaseModel):
    operator_id: int
    operator_name: str
    jobs: int
    hours: Decimal
    daily_wage: Decimal
    estimated_pay: Decimal


class OperatorPaymentsResponse(BaseModel):
    items: list[OperatorPaymentItem]
