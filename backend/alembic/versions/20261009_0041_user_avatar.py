"""A profile photo per account (path of the WebP under MEDIA_ROOT, empty = initials).

Revision ID: 20261009_0041
Revises: 20261002_0040
Create Date: 2026-10-09
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261009_0041"
down_revision: str | None = "20261002_0040"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("avatar_path", sa.String(length=255), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "avatar_path")
