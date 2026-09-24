"""fix farm zone topology trigger record access

Revision ID: 20260803_0007
Revises: 20260803_0006
Create Date: 2026-08-03
"""

from __future__ import annotations

from alembic import op

revision = "20260803_0007"
down_revision = "20260803_0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION enforce_farm_has_zone() RETURNS trigger AS $$
        DECLARE
            target_farm_id uuid;
        BEGIN
            IF TG_TABLE_NAME = 'farms' THEN
                IF TG_OP = 'DELETE' THEN
                    target_farm_id := OLD.id;
                ELSE
                    target_farm_id := NEW.id;
                END IF;
            ELSIF TG_OP = 'DELETE' THEN
                target_farm_id := OLD.farm_id;
            ELSE
                target_farm_id := NEW.farm_id;
            END IF;

            IF EXISTS (SELECT 1 FROM farms WHERE id = target_farm_id)
                AND NOT EXISTS (SELECT 1 FROM farm_zones WHERE farm_id = target_farm_id) THEN
                RAISE EXCEPTION 'A farm must have at least one zone';
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )


def downgrade() -> None:
    pass
