"""Cattle only for the prototype: sheep and goats are removed.

The demo sheep and goats go with their collars and vaccinations. Their documents
are kept, no longer tied to an animal or a vaccination. From now on the database
accepts cattle only.

Downgrade lifts the rule but cannot bring the removed animals back: restore them
from the backup taken before (backups/farmlink-avant-bovins-seulement-*.dump).

Revision ID: 20261001_0036
Revises: 20261001_0035
Create Date: 2026-10-01
"""

from collections.abc import Sequence

from alembic import op

revision: str = "20261001_0036"
down_revision: str | None = "20261001_0035"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SMALL_RUMINANTS = "SELECT id FROM animals WHERE species IN ('SHEEP', 'GOAT')"


def upgrade() -> None:
    # Documents are kept: they only lose their link to the animal and its vaccinations.
    op.execute(
        "UPDATE documents SET vaccination_id = NULL WHERE vaccination_id IN "
        f"(SELECT id FROM vaccinations WHERE animal_id IN ({SMALL_RUMINANTS}))"
    )
    op.execute(f"UPDATE documents SET animal_id = NULL WHERE animal_id IN ({SMALL_RUMINANTS})")
    op.execute(f"DELETE FROM esp32_devices WHERE animal_id IN ({SMALL_RUMINANTS})")
    # Parents point at animals too: a calf never keeps a removed parent.
    op.execute(f"UPDATE animals SET mother_id = NULL WHERE mother_id IN ({SMALL_RUMINANTS})")
    op.execute(f"UPDATE animals SET father_id = NULL WHERE father_id IN ({SMALL_RUMINANTS})")
    # Vaccinations and the other records of these animals follow them (ON DELETE CASCADE).
    op.execute("DELETE FROM animals WHERE species IN ('SHEEP', 'GOAT')")
    op.create_check_constraint("ck_animals_cattle_only", "animals", "species = 'COW'")


def downgrade() -> None:
    op.drop_constraint("ck_animals_cattle_only", "animals", type_="check")
