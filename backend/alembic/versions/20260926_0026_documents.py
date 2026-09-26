"""Documents of farms and animals, with a per-farm yearly number.

Revision ID: 20260926_0026
Revises: 20260926_0025
Create Date: 2026-09-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "20260926_0026"
down_revision: str | None = "20260926_0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TYPES = (
    "'PRESCRIPTION', 'LAB_RESULT', 'CERTIFICATE', 'REPORT', 'HEALTH_BOOK', 'PHOTO', "
    "'INVOICE', 'OTHER'"
)


def _fk(column: str, table: str, ondelete: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column], [f"{table}.id"], name=f"fk_documents_{column}_{table}", ondelete=ondelete
    )


def upgrade() -> None:
    uuid = postgresql.UUID(as_uuid=True)
    op.create_table(
        "documents",
        sa.Column("id", uuid, nullable=False),
        sa.Column("farm_id", uuid, nullable=False),
        sa.Column("animal_id", uuid, nullable=True),
        sa.Column("number", sa.String(length=20), nullable=False),
        sa.Column("doc_type", sa.String(length=20), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("document_date", sa.Date(), nullable=False),
        sa.Column("source", sa.String(length=20), nullable=False),
        sa.Column("file_path", sa.String(length=500), nullable=False),
        sa.Column("thumbnail_path", sa.String(length=500), nullable=True),
        sa.Column("mime_type", sa.String(length=60), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=True),
        sa.Column(
            "tags",
            postgresql.ARRAY(sa.String(length=40)),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
        sa.Column("diagnosis_id", uuid, nullable=True),
        sa.Column("treatment_id", uuid, nullable=True),
        sa.Column("visit_id", uuid, nullable=True),
        sa.Column("uploaded_by", uuid, nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", uuid, nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(f"doc_type IN ({TYPES})", name="doc_type"),
        sa.CheckConstraint("source IN ('UPLOAD', 'SCAN', 'GENERATED')", name="source"),
        sa.CheckConstraint(
            "mime_type IN ('application/pdf', 'image/jpeg', 'image/png')", name="mime_type"
        ),
        sa.CheckConstraint("size_bytes > 0", name="size_bytes"),
        _fk("farm_id", "farms", "CASCADE"),
        _fk("animal_id", "animals", "SET NULL"),
        _fk("diagnosis_id", "diagnoses", "SET NULL"),
        _fk("treatment_id", "treatments", "SET NULL"),
        sa.ForeignKeyConstraint(
            ["visit_id"],
            ["vet_visits.id"],
            name="fk_documents_visit_id_vet_visits",
            ondelete="SET NULL",
        ),
        _fk("uploaded_by", "users", "SET NULL"),
        _fk("deleted_by", "users", "SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_documents"),
        sa.UniqueConstraint("farm_id", "number", name="uq_documents_farm_number"),
    )
    op.create_index("ix_documents_farm_id", "documents", ["farm_id"])
    op.create_index("ix_documents_animal_id", "documents", ["animal_id"])

    op.create_table(
        "document_counters",
        sa.Column("farm_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("last_number", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["farm_id"], ["farms.id"], name="fk_document_counters_farm_id_farms", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("farm_id", "year", name="pk_document_counters"),
    )


def downgrade() -> None:
    # Stored files are left in MEDIA_ROOT: removing the tables never deletes farm files.
    op.drop_table("document_counters")
    op.drop_index("ix_documents_animal_id", table_name="documents")
    op.drop_index("ix_documents_farm_id", table_name="documents")
    op.drop_table("documents")
