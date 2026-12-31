"""Keep a short, masked preview of each LLM request for the run's "behind the scenes" panel.

Revision ID: 3a9d5e7f2c18
Revises: 8e4f2b6c1d07
Create Date: 2026-12-10 20:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "3a9d5e7f2c18"
down_revision: str | Sequence[str] | None = "8e4f2b6c1d07"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add llm_calls.request_preview (empty for every call before)."""
    op.add_column("llm_calls", sa.Column("request_preview", sa.Text(), nullable=True))


def downgrade() -> None:
    """Remove llm_calls.request_preview."""
    op.drop_column("llm_calls", "request_preview")
