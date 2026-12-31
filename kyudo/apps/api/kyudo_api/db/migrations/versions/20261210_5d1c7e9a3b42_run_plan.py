"""Keep the Coordinator's plan on the run, so the run view can show it.

Revision ID: 5d1c7e9a3b42
Revises: 122828a08a5a
Create Date: 2026-12-10 09:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "5d1c7e9a3b42"
down_revision: str | Sequence[str] | None = "122828a08a5a"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add runs.plan (empty for runs started before)."""
    op.add_column("runs", sa.Column("plan", postgresql.JSONB(astext_type=sa.Text()), nullable=True))


def downgrade() -> None:
    """Remove runs.plan."""
    op.drop_column("runs", "plan")
