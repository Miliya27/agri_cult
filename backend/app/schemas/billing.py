from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    invoice_id: int
    amount: Decimal
    method: str
    reference: str | None
    paid_at: datetime
    recorded_by: int
    recorded_by_name: str


class InvoiceSummaryOut(BaseModel):
    id: int
    booking_id: int | None
    tool_rental_id: int | None
    farmer_id: int
    farmer_name: str
    machine_type_name: str | None = None
    quantity: Decimal
    unit: str
    rate: Decimal
    subtotal: Decimal
    discount: Decimal
    extra_charges: Decimal
    total: Decimal
    paid: Decimal
    balance: Decimal
    status: str
    issued_at: datetime


class InvoiceDetailOut(InvoiceSummaryOut):
    payments: list[PaymentOut] = Field(default_factory=list)


class PaymentCreateRequest(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    method: Literal["cash", "upi"]
    reference: str | None = None


class PaymentCreateResponse(BaseModel):
    payment_id: int
    invoice_id: int
    total: Decimal
    paid: Decimal
    balance: Decimal
    invoice_status: str
