"""Keep a link on a run event, e.g. to the GitLab issue Kyudo created after approval.

Revision ID: 8e4f2b6c1d07
Revises: 5d1c7e9a3b42
Create Date: 2026-12-10 19:10:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "8e4f2b6c1d07"
down_revision: str | Sequence[str] | None = "5d1c7e9a3b42"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add run_events.link (empty for every event before)."""
    op.add_column("run_events", sa.Column("link", sa.Text(), nullable=True))


def downgrade() -> None:
    """Remove run_events.link."""
    op.drop_column("run_events", "link")
