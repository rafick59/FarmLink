"""Farm tasks given by the owner or the manager.

Revision ID: 20260927_0028
Revises: 20260926_0027
Create Date: 2026-09-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260927_0028"
down_revision: str | None = "20260926_0027"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    uuid = postgresql.UUID(as_uuid=True)
    op.create_table(
        "tasks",
        sa.Column("id", uuid, nullable=False),
        sa.Column("farm_id", uuid, nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("due_time", sa.Time(), nullable=True),
        sa.Column("priority", sa.String(length=10), nullable=False),
        sa.Column("status", sa.String(length=15), nullable=False),
        sa.Column("recurrence", sa.String(length=10), nullable=False),
        sa.Column("assigned_to", uuid, nullable=True),
        sa.Column("assigned_by", uuid, nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completion_comment", sa.Text(), nullable=True),
        sa.Column("completion_document_id", uuid, nullable=True),
        sa.Column("reminded_on", sa.Date(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("priority IN ('NORMAL', 'URGENT')", name="priority"),
        sa.CheckConstraint("status IN ('TODO', 'IN_PROGRESS', 'DONE')", name="status"),
        sa.CheckConstraint(
            "recurrence IN ('NONE', 'DAILY', 'WEEKLY', 'MONTHLY')", name="recurrence"
        ),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_tasks_farm_id_farms", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["assigned_to"], ["users.id"], name="fk_tasks_assigned_to_users", ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["assigned_by"], ["users.id"], name="fk_tasks_assigned_by_users", ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["completion_document_id"],
            ["documents.id"],
            name="fk_tasks_completion_document_id_documents",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_tasks"),
    )
    for column in ("farm_id", "due_date", "status", "assigned_to", "assigned_by"):
        op.create_index(f"ix_tasks_{column}", "tasks", [column])
    op.create_table(
        "task_animals",
        sa.Column("task_id", uuid, nullable=False),
        sa.Column("animal_id", uuid, nullable=False),
        sa.ForeignKeyConstraint(
            ["task_id"], ["tasks.id"], name="fk_task_animals_task_id_tasks", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["animal_id"],
            ["animals.id"],
            name="fk_task_animals_animal_id_animals",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("task_id", "animal_id", name="pk_task_animals"),
    )


def downgrade() -> None:
    op.drop_table("task_animals")
    for column in ("assigned_by", "assigned_to", "status", "due_date", "farm_id"):
        op.drop_index(f"ix_tasks_{column}", table_name="tasks")
    op.drop_table("tasks")
