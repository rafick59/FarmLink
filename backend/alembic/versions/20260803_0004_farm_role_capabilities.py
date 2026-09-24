"""add farm role capabilities and normalize employee role

Revision ID: 20260803_0004
Revises: 20260803_0003
Create Date: 2026-08-03
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20260803_0004"
down_revision = "20260803_0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "user_farms",
        sa.Column(
            "can_manage_animals",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column(
        "user_farms",
        sa.Column(
            "can_record_animal_data",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column(
        "user_farms",
        sa.Column(
            "can_manage_health",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )

    op.execute(
        """
        DO $$
        DECLARE
            old_role_id uuid;
            worker_role_id uuid;
        BEGIN
            SELECT id INTO old_role_id FROM roles WHERE name = 'EMPLOYEE';
            IF old_role_id IS NULL THEN
                RETURN;
            END IF;

            SELECT id INTO worker_role_id FROM roles WHERE name = 'FARM_WORKER';
            IF worker_role_id IS NULL THEN
                UPDATE roles SET name = 'FARM_WORKER' WHERE id = old_role_id;
            ELSE
                INSERT INTO user_roles (user_id, role_id)
                SELECT user_id, worker_role_id
                FROM user_roles
                WHERE role_id = old_role_id
                ON CONFLICT DO NOTHING;
                DELETE FROM user_roles WHERE role_id = old_role_id;
                DELETE FROM roles WHERE id = old_role_id;
            END IF;
        END;
        $$
        """
    )

    op.execute(
        """
        UPDATE user_farms
        SET role_name = 'FARM_WORKER'
        WHERE role_name = 'EMPLOYEE'
        """
    )

    op.execute(
        """
        UPDATE user_farms
        SET
            can_view = true,
            can_manage_farm = CASE
                WHEN role_name IN ('FARM_OWNER', 'FARM_MANAGER') THEN true ELSE false END,
            can_manage_users = CASE
                WHEN role_name IN ('FARM_OWNER', 'FARM_MANAGER') THEN true ELSE false END,
            can_manage_infrastructure = false,
            can_create_zones = false,
            can_manage_animals = CASE
                WHEN role_name IN ('FARM_OWNER', 'FARM_MANAGER') THEN true ELSE false END,
            can_record_animal_data = CASE
                WHEN role_name IN ('FARM_OWNER', 'FARM_MANAGER', 'VETERINARIAN', 'FARM_WORKER')
                THEN true ELSE false END,
            can_manage_health = CASE
                WHEN role_name IN ('FARM_OWNER', 'VETERINARIAN') THEN true ELSE false END
        WHERE role_name IN (
            'FARM_OWNER', 'FARM_MANAGER', 'VETERINARIAN', 'FARM_WORKER', 'READ_ONLY'
        )
        """
    )


def downgrade() -> None:
    op.drop_column("user_farms", "can_manage_health")
    op.drop_column("user_farms", "can_record_animal_data")
    op.drop_column("user_farms", "can_manage_animals")
