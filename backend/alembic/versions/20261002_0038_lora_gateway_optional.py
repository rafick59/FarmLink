"""A farm no longer needs a LoRa gateway (prototype: the collars reach the PC over WiFi).

The rule comes back on downgrade; the function stays for it.

Revision ID: 20261002_0038
Revises: 20261002_0037
Create Date: 2026-10-02
"""

from collections.abc import Sequence

from alembic import op

revision: str = "20261002_0038"
down_revision: str | None = "20261002_0037"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS farms_require_lora_gateway ON farms")
    op.execute("DROP TRIGGER IF EXISTS lora_gateway_changes_keep_farms_covered ON lora_gateways")


def downgrade() -> None:
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER farms_require_lora_gateway
        AFTER INSERT ON farms DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_farm_has_lora_gateway()
        """
    )
    op.execute(
        """
        CREATE CONSTRAINT TRIGGER lora_gateway_changes_keep_farms_covered
        AFTER INSERT OR UPDATE OR DELETE ON lora_gateways DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION enforce_farm_has_lora_gateway()
        """
    )
