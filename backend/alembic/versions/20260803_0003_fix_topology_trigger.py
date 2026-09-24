"""fix raspberry topology trigger

Revision ID: 20260803_0003
Revises: 20260803_0002
Create Date: 2026-08-03
"""

from __future__ import annotations

from alembic import op

revision = "20260803_0003"
down_revision = "20260803_0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION enforce_lora_has_raspberry_pi() RETURNS trigger AS $$
        DECLARE
            target_lora_id uuid;
        BEGIN
            IF TG_TABLE_NAME = 'lora_gateways' THEN
                target_lora_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
            ELSE
                target_lora_id := CASE
                    WHEN TG_OP = 'DELETE' THEN OLD.lora_gateway_id
                    ELSE NEW.lora_gateway_id
                END;
                IF TG_OP = 'UPDATE' AND OLD.lora_gateway_id IS DISTINCT FROM NEW.lora_gateway_id
                    AND EXISTS (SELECT 1 FROM lora_gateways WHERE id = OLD.lora_gateway_id)
                    AND NOT EXISTS (
                        SELECT 1
                        FROM raspberry_pi_gateways
                        WHERE lora_gateway_id = OLD.lora_gateway_id
                    ) THEN
                    RAISE EXCEPTION 'Each LoRa gateway must have at least one Raspberry Pi gateway';
                END IF;
            END IF;

            IF EXISTS (SELECT 1 FROM lora_gateways WHERE id = target_lora_id)
                AND NOT EXISTS (
                    SELECT 1 FROM raspberry_pi_gateways WHERE lora_gateway_id = target_lora_id
                ) THEN
                RAISE EXCEPTION 'Each LoRa gateway must have at least one Raspberry Pi gateway';
            END IF;
            RETURN NULL;
        END;
        $$ LANGUAGE plpgsql
        """
    )


def downgrade() -> None:
    pass
