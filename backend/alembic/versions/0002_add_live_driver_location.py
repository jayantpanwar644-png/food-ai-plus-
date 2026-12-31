"""Add live driver GPS tracking columns to delivery_assignments

Revision ID: 0002_add_live_driver_location
Revises: 0001_initial_schema
Create Date: 2026-12-30

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_add_live_driver_location"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("delivery_assignments") as batch_op:
        batch_op.add_column(sa.Column("driver_latitude", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("driver_longitude", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("driver_speed_kmh", sa.Float(), nullable=True))
        batch_op.add_column(
            sa.Column("driver_location_updated_at", sa.DateTime(timezone=True), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table("delivery_assignments") as batch_op:
        batch_op.drop_column("driver_location_updated_at")
        batch_op.drop_column("driver_speed_kmh")
        batch_op.drop_column("driver_longitude")
        batch_op.drop_column("driver_latitude")
