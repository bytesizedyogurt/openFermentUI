"""What people pin on a flowsheet's sheet, as a table of its own (project_state.py).

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-25

A pin names units, streams and values of a kept flowsheet record by ref, with
the question it answers and a note; a view keeps how the sheet was looked at.
Each is a row of `pins`, kept whole by its id, as the page sends it.
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0011'
down_revision: str | Sequence[str] | None = '0010'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('pins',
    sa.Column('project_id', sa.Text(), nullable=False),
    sa.Column('id', sa.Text(), nullable=False),
    sa.Column('body', postgresql.JSON(astext_type=sa.Text()), nullable=False),
    sa.Column('created_by', sa.Text(), nullable=False),
    sa.Column('created_at', postgresql.TIMESTAMP(timezone=True), server_default=sa.text('clock_timestamp()'), nullable=False),
    sa.Column('updated_at', postgresql.TIMESTAMP(timezone=True), server_default=sa.text('clock_timestamp()'), nullable=False),
    sa.ForeignKeyConstraint(['project_id'], ['openferment.projects.id'], name=op.f('fk_pins_project_id'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('project_id', 'id', name=op.f('pk_pins')),
    schema='openferment'
    )


def downgrade() -> None:
    op.drop_table('pins', schema='openferment')
