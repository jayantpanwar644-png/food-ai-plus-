"""Add delivery_mode column to delivery_assignments

Revision ID: 0003_add_delivery_mode
Revises: 0002_add_live_driver_location
Create Date: 2026-12-31

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_add_delivery_mode"
down_revision: Union[str, None] = "0002_add_live_driver_location"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("delivery_assignments") as batch_op:
        batch_op.add_column(
            sa.Column(
                "delivery_mode",
                sa.String(length=20),
                nullable=False,
                server_default="partner",
            )
        )
        batch_op.create_check_constraint(
            "valid_delivery_mode",
            "delivery_mode IN ('partner', 'self_pickup')",
        )


def downgrade() -> None:
    with op.batch_alter_table("delivery_assignments") as batch_op:
        batch_op.drop_constraint("valid_delivery_mode", type_="check")
        batch_op.drop_column("delivery_mode")
