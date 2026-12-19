from sqlalchemy import DateTime, Numeric
from sqlalchemy.dialects.postgresql import TSTZRANGE

import app.models  # noqa: F401
from app.core.db import Base

EXPECTED_TABLES = {
    "users",
    "villages",
    "village_distances",
    "group_rates",
    "farmers",
    "fields",
    "operators",
    "machine_types",
    "machines",
    "bookings",
    "allocations",
    "jobs",
    "job_photos",
    "fuel_logs",
    "invoices",
    "payments",
    "tool_rentals",
    "maintenance_records",
    "notifications",
}


def test_metadata_contains_expected_tables() -> None:
    assert set(Base.metadata.tables.keys()) == EXPECTED_TABLES


def test_key_column_types_and_rules() -> None:
    allocations = Base.metadata.tables["allocations"]
    assert isinstance(allocations.c.slot.type, TSTZRANGE)

    invoices = Base.metadata.tables["invoices"]
    assert "gst" not in invoices.c
    for col in ("rate", "subtotal", "discount", "extra_charges", "total"):
        col_type = invoices.c[col].type
        assert isinstance(col_type, Numeric)
        assert (col_type.precision, col_type.scale) == (12, 2)

    payments = Base.metadata.tables["payments"]
    assert isinstance(payments.c.amount.type, Numeric)
    assert (payments.c.amount.type.precision, payments.c.amount.type.scale) == (12, 2)

    for table in Base.metadata.tables.values():
        for column in table.columns:
            if isinstance(column.type, DateTime):
                assert column.type.timezone is True, f"{table.name}.{column.name} must be UTC timestamptz"
