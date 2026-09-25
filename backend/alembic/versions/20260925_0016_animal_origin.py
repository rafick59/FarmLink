"""Record where each animal comes from, so pedigree-only ancestors can be stored.

origin = ACQUIRED (bought or brought to the farm), BORN_ON_FARM, or ANCESTOR
(an animal that never lived on the farm and is only recorded for the family tree).
Existing animals are considered ACQUIRED.

Revision ID: 20260925_0016
Revises: 20260925_0015
Create Date: 2026-09-25
"""

import sqlalchemy as sa

from alembic import op

revision = "20260925_0016"
down_revision = "20260925_0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "animals",
        sa.Column("origin", sa.String(length=20), nullable=False, server_default="ACQUIRED"),
    )
    op.create_check_constraint(
        "ck_animals_origin", "animals", "origin IN ('ACQUIRED', 'BORN_ON_FARM', 'ANCESTOR')"
    )
    op.create_index("ix_animals_mother_id", "animals", ["mother_id"])
    op.create_index("ix_animals_father_id", "animals", ["father_id"])


def downgrade() -> None:
    # Ancestor records are kept (no data loss); they simply become ordinary animals again.
    op.drop_index("ix_animals_father_id", table_name="animals")
    op.drop_index("ix_animals_mother_id", table_name="animals")
    op.drop_constraint("ck_animals_origin", "animals", type_="check")
    op.drop_column("animals", "origin")
