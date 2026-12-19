"""add analytics indexes

Revision ID: ed66762a527f
Revises: 6a17b0e65594
Create Date: 2026-12-20 02:41:38.587857

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'ed66762a527f'
down_revision: Union[str, Sequence[str], None] = '6a17b0e65594'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_index("ix_bookings_status", "bookings", ["status"], unique=False)
    op.create_index("ix_allocations_machine_id", "allocations", ["machine_id"], unique=False)
    op.create_index("ix_payments_invoice_id", "payments", ["invoice_id"], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_payments_invoice_id", table_name="payments")
    op.drop_index("ix_allocations_machine_id", table_name="allocations")
    op.drop_index("ix_bookings_status", table_name="bookings")
