"""Farm members: several farms per account, membership metadata, user phone.

Revision ID: 20260926_0017
Revises: 20260925_0016
Create Date: 2026-09-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260926_0017"
down_revision: str | None = "20260925_0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Farm owners and managers now manage collars, cameras and zones of their farm.
INFRASTRUCTURE_ROLES = "('FARM_OWNER', 'FARM_MANAGER')"


def upgrade() -> None:
    op.rename_table("user_farms", "farm_members")
    op.execute("ALTER TABLE farm_members RENAME CONSTRAINT pk_user_farms TO pk_farm_members")
    op.execute(
        "ALTER TABLE farm_members RENAME CONSTRAINT uq_user_farms_user_farm "
        "TO uq_farm_members_user_farm"
    )
    op.execute(
        "ALTER TABLE farm_members RENAME CONSTRAINT fk_user_farms_farm_id_farms "
        "TO fk_farm_members_farm_id_farms"
    )
    op.execute(
        "ALTER TABLE farm_members RENAME CONSTRAINT fk_user_farms_user_id_users "
        "TO fk_farm_members_user_id_users"
    )
    op.execute("ALTER INDEX ix_user_farms_farm_id RENAME TO ix_farm_members_farm_id")
    op.execute("ALTER INDEX ix_user_farms_user_id RENAME TO ix_farm_members_user_id")

    # A veterinarian may follow several farms served by this installation.
    op.drop_constraint("uq_user_farms_user", "farm_members", type_="unique")

    op.add_column(
        "farm_members",
        sa.Column(
            "invited_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL", name="fk_farm_members_invited_by_users"),
            nullable=True,
        ),
    )
    op.add_column(
        "farm_members",
        sa.Column(
            "joined_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.execute("UPDATE farm_members SET joined_at = created_at")
    op.add_column(
        "farm_members",
        sa.Column("active", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.execute(
        "UPDATE farm_members SET can_manage_infrastructure = true, can_create_zones = true "
        f"WHERE role_name IN {INFRASTRUCTURE_ROLES}"
    )

    op.add_column("users", sa.Column("phone", sa.String(length=40), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "phone")

    connection = op.get_bind()
    shared = connection.scalar(
        sa.text(
            "SELECT count(*) FROM (SELECT user_id FROM farm_members "
            "GROUP BY user_id HAVING count(*) > 1) AS shared"
        )
    )
    if shared:
        raise RuntimeError(
            f"{shared} account(s) belong to several farms. Remove the extra memberships "
            "before downgrading: the previous schema allows one farm per account."
        )

    op.execute(
        "UPDATE farm_members SET can_manage_infrastructure = false, can_create_zones = false "
        f"WHERE role_name IN {INFRASTRUCTURE_ROLES}"
    )
    op.drop_column("farm_members", "active")
    op.drop_column("farm_members", "joined_at")
    op.drop_constraint("fk_farm_members_invited_by_users", "farm_members", type_="foreignkey")
    op.drop_column("farm_members", "invited_by")
    op.create_unique_constraint("uq_user_farms_user", "farm_members", ["user_id"])

    op.execute("ALTER INDEX ix_farm_members_user_id RENAME TO ix_user_farms_user_id")
    op.execute("ALTER INDEX ix_farm_members_farm_id RENAME TO ix_user_farms_farm_id")
    op.execute(
        "ALTER TABLE farm_members RENAME CONSTRAINT fk_farm_members_user_id_users "
        "TO fk_user_farms_user_id_users"
    )
    op.execute(
        "ALTER TABLE farm_members RENAME CONSTRAINT fk_farm_members_farm_id_farms "
        "TO fk_user_farms_farm_id_farms"
    )
    op.execute(
        "ALTER TABLE farm_members RENAME CONSTRAINT uq_farm_members_user_farm "
        "TO uq_user_farms_user_farm"
    )
    op.execute("ALTER TABLE farm_members RENAME CONSTRAINT pk_farm_members TO pk_user_farms")
    op.rename_table("farm_members", "user_farms")
