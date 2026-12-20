"""add is_assumed_rate to machine_types

Revision ID: 86d722de92b4
Revises: ed66762a527f
Create Date: 2026-12-20 05:32:04.466585

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '86d722de92b4'
down_revision: Union[str, Sequence[str], None] = 'ed66762a527f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "machine_types",
        sa.Column(
            "is_assumed_rate",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.execute(
        "UPDATE machine_types SET is_assumed_rate = true WHERE code = 'straw_reaper'"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("machine_types", "is_assumed_rate")
