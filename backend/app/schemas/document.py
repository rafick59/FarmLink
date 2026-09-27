from __future__ import annotations

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models.document import DocumentType

MAX_TAGS = 10


class DocumentMeta(BaseModel):
    """What the person says about the file (the file itself comes as multipart)."""

    model_config = {"use_enum_values": True}

    doc_type: DocumentType
    title: str = Field(min_length=2, max_length=200)
    document_date: date | None = None  # today when empty
    tags: list[str] = Field(default_factory=list, max_length=MAX_TAGS)
    diagnosis_id: UUID | None = None
    treatment_id: UUID | None = None
    visit_id: UUID | None = None
    vaccination_id: UUID | None = None
    deworming_id: UUID | None = None
    screening_id: UUID | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        return value.strip()

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, values: list[str]) -> list[str]:
        cleaned: list[str] = []
        for value in values:
            tag = value.strip().lower()
            if len(tag) > 40:
                raise ValueError("A tag is 40 characters at most")
            if tag and tag not in cleaned:
                cleaned.append(tag)
        return cleaned


class DocumentRead(BaseModel):
    id: UUID
    farm_id: UUID
    animal_id: UUID | None
    number: str
    doc_type: str
    title: str
    document_date: date
    source: str
    mime_type: str
    size_bytes: int
    page_count: int | None
    tags: list[str]
    diagnosis_id: UUID | None
    treatment_id: UUID | None
    visit_id: UUID | None
    vaccination_id: UUID | None
    deworming_id: UUID | None
    screening_id: UUID | None
    uploaded_by: UUID | None
    created_at: datetime
    file_url: str
    thumbnail_url: str | None
