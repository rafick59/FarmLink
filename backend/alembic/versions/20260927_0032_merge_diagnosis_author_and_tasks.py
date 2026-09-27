"""Joins the two lines of migrations made in parallel: the diagnosis author (0027)
and the journal, tasks, notifications and act documents (0027 audit → 0031).

Nothing changes in the tables; each line keeps its own steps.

Revision ID: 20260927_0032
Revises: 20260927_0027, 20260927_0031
Create Date: 2026-09-27
"""

from collections.abc import Sequence

revision: str = "20260927_0032"
down_revision: tuple[str, ...] = ("20260927_0027", "20260927_0031")
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
