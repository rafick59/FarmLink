from __future__ import annotations

import builtins
import hashlib
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import media
from app.core.config import get_settings
from app.core.exceptions import (
    FileTooLarge,
    PermissionDenied,
    ResourceNotFound,
    SpatialRuleViolation,
    UnsupportedFile,
)
from app.core.permissions import FARM_OWNER, READ_ONLY, SYSTEM_ADMIN, VETERINARIAN
from app.core.time import farm_today
from app.models.animal import Animal, AnimalOrigin
from app.models.document import Document, DocumentCounter, DocumentSource
from app.models.health_records import Deworming, Screening, Vaccination
from app.models.user import User
from app.models.veterinary import Diagnosis, Treatment, VetVisit
from app.schemas.document import DocumentMeta, DocumentRead
from app.services.audit import changes_between, record_action, snapshot
from app.services.notification_service import notify_vet_act, publish
from app.services.veterinary_service import VeterinaryService

# Besides its author, who may edit or delete a document.
DOCUMENT_MANAGERS = {FARM_OWNER, SYSTEM_ADMIN}


class DocumentService:
    """Farm and animal documents. Every member of the farm sees them; every member
    except read-only adds them; the author or the owner edits and deletes them."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.members = VeterinaryService(session)

    # --- adding ------------------------------------------------------------------------

    async def add(
        self,
        farm_id: UUID,
        animal_id: UUID | None,
        meta: DocumentMeta,
        content: bytes,
        user: User,
        source: DocumentSource = DocumentSource.UPLOAD,
        number: str | None = None,  # already reserved when printed on a generated PDF
    ) -> Document:
        role = await self.members.member_role(farm_id, user)
        if role == READ_ONLY:
            raise PermissionDenied("Read-only members cannot add documents")
        if animal_id is not None:
            await self._check_animal(farm_id, animal_id)
        await self._check_links(farm_id, animal_id, meta)
        try:
            mime, page_count = media.check_content(content)
        except media.InvalidFile as error:
            raise UnsupportedFile(str(error)) from error

        stored = media.save(farm_id, content, mime)
        preview = media.thumbnail(content, mime)
        thumbnail_path = (
            media.save(farm_id, preview, media.JPEG, suffix="-thumb") if preview else None
        )
        document = Document(
            farm_id=farm_id,
            animal_id=animal_id,
            number=number or await self.next_number(farm_id),
            doc_type=meta.doc_type,
            title=meta.title,
            document_date=meta.document_date or farm_today(),
            source=source.value,
            file_path=stored,
            thumbnail_path=thumbnail_path,
            mime_type=mime,
            size_bytes=len(content),
            sha256=hashlib.sha256(content).hexdigest(),
            page_count=page_count,
            tags=meta.tags,
            diagnosis_id=meta.diagnosis_id,
            treatment_id=meta.treatment_id,
            visit_id=meta.visit_id,
            vaccination_id=meta.vaccination_id,
            deworming_id=meta.deworming_id,
            screening_id=meta.screening_id,
            uploaded_by=user.id,
        )
        self.session.add(document)
        notes = []
        if role == VETERINARIAN and document.doc_type == "LAB_RESULT":
            animal = await self.session.get(Animal, animal_id) if animal_id else None
            notes = await notify_vet_act(
                self.session,
                vet=user,
                farm_id=farm_id,
                kind="VET_LAB_RESULT",
                animal_id=animal_id,
                animal_label=(animal.name or animal.ear_tag) if animal else None,
                data={"title": document.title, "number": document.number},
            )
        try:
            await self.session.commit()
        except Exception:
            await self.session.rollback()
            for path in (stored, thumbnail_path):
                if path:
                    media.resolve(path).unlink(missing_ok=True)
            raise
        await self.session.refresh(document)
        await publish(notes)
        return document

    async def add_scan(
        self,
        farm_id: UUID,
        animal_id: UUID | None,
        meta: DocumentMeta,
        photos: list[bytes],
        user: User,
    ) -> Document:
        if await self.members.member_role(farm_id, user) == READ_ONLY:
            raise PermissionDenied("Read-only members cannot add documents")
        try:
            pdf = media.images_to_pdf(photos)
        except media.InvalidFile as error:
            raise UnsupportedFile(str(error)) from error
        if len(pdf) > media.max_upload_bytes():
            raise FileTooLarge(
                f"The scanned PDF exceeds {get_settings().MAX_UPLOAD_MB} MB: use fewer photos"
            )
        return await self.add(farm_id, animal_id, meta, pdf, user, DocumentSource.SCAN)

    # --- reading -----------------------------------------------------------------------

    async def list(
        self,
        farm_id: UUID,
        user: User,
        *,
        animal_id: UUID | None = None,
        doc_type: str | None = None,
        search: str | None = None,
    ) -> builtins.list[Document]:
        await self.members.member_role(farm_id, user)
        statement = select(Document).where(
            Document.farm_id == farm_id, Document.deleted_at.is_(None)
        )
        if animal_id is not None:
            statement = statement.where(Document.animal_id == animal_id)
        if doc_type:
            statement = statement.where(Document.doc_type == doc_type)
        if search:
            pattern = f"%{search.strip()}%"
            statement = statement.where(
                or_(
                    Document.title.ilike(pattern),
                    Document.number.ilike(pattern),
                    func.array_to_string(Document.tags, " ").ilike(pattern),
                )
            )
        statement = statement.order_by(Document.document_date.desc(), Document.created_at.desc())
        return list(await self.session.scalars(statement.limit(500)))

    async def list_for_animal(
        self, animal_id: UUID, user: User, *, doc_type: str | None, search: str | None
    ) -> builtins.list[Document]:
        animal = await self.members.get_animal(animal_id)
        return await self.list(
            animal.farm_id, user, animal_id=animal.id, doc_type=doc_type, search=search
        )

    async def get(self, document_id: UUID, user: User) -> Document:
        document = await self.session.get(Document, document_id)
        if document is None or document.deleted_at is not None:
            raise ResourceNotFound("Document not found")
        await self.members.member_role(document.farm_id, user)
        return document

    # --- changing ----------------------------------------------------------------------

    async def update(self, document_id: UUID, meta: DocumentMeta, user: User) -> Document:
        document = await self._editable(document_id, user)
        await self._check_links(document.farm_id, document.animal_id, meta)
        fields = ["doc_type", "title", "document_date", "tags"]
        before = snapshot(document, fields)
        document.doc_type = meta.doc_type
        document.title = meta.title
        document.document_date = meta.document_date or document.document_date
        document.tags = meta.tags
        document.diagnosis_id = meta.diagnosis_id
        document.treatment_id = meta.treatment_id
        document.visit_id = meta.visit_id
        document.vaccination_id = meta.vaccination_id
        document.deworming_id = meta.deworming_id
        document.screening_id = meta.screening_id
        await record_action(
            self.session,
            actor=user,
            farm_id=document.farm_id,
            action="document.updated",
            resource_type="document",
            resource_id=document.id,
            changes=changes_between(before, snapshot(document, fields)),
            details={"number": document.number, "animal_id": document.animal_id},
        )
        await self.session.commit()
        await self.session.refresh(document)
        return document

    async def delete(self, document_id: UUID, user: User) -> None:
        document = await self._editable(document_id, user)
        document.deleted_at = datetime.now(timezone.utc)
        document.deleted_by = user.id
        await record_action(
            self.session,
            actor=user,
            farm_id=document.farm_id,
            action="document.deleted",
            resource_type="document",
            resource_id=document.id,
            details={
                "number": document.number,
                "title": document.title,
                "animal_id": document.animal_id,
            },
        )
        await self.session.commit()

    # --- helpers -----------------------------------------------------------------------

    async def _editable(self, document_id: UUID, user: User) -> Document:
        document = await self.get(document_id, user)
        role = await self.members.member_role(document.farm_id, user)
        if document.uploaded_by != user.id and role not in DOCUMENT_MANAGERS:
            raise PermissionDenied("Only the author or the farm owner can change this document")
        return document

    async def next_number(self, farm_id: UUID) -> str:
        """FP-<year>-<6 digits>, one sequence per farm and per year."""
        year = farm_today().year
        await self.session.execute(
            insert(DocumentCounter)
            .values(farm_id=farm_id, year=year, last_number=0)
            .on_conflict_do_nothing()
        )
        counter = await self.session.scalar(
            select(DocumentCounter)
            .where(DocumentCounter.farm_id == farm_id, DocumentCounter.year == year)
            .with_for_update()
        )
        assert counter is not None
        counter.last_number += 1
        return f"FP-{year}-{counter.last_number:06d}"

    async def _check_animal(self, farm_id: UUID, animal_id: UUID) -> None:
        animal = await self.session.get(Animal, animal_id)
        if animal is None or animal.farm_id != farm_id:
            raise ResourceNotFound("Animal not found")
        if animal.origin == AnimalOrigin.ANCESTOR.value:
            raise SpatialRuleViolation("An ancestor never lived on the farm")

    async def _check_links(self, farm_id: UUID, animal_id: UUID | None, meta: DocumentMeta) -> None:
        """Linked acts (diagnosis, treatment, vaccine…) belong to the same farm (and animal)."""
        for model, linked_id in (
            (Diagnosis, meta.diagnosis_id),
            (Treatment, meta.treatment_id),
            (Vaccination, meta.vaccination_id),
            (Deworming, meta.deworming_id),
            (Screening, meta.screening_id),
        ):
            if linked_id is None:
                continue
            record: Any = await self.session.get(model, linked_id)
            if (
                record is None
                or record.farm_id != farm_id
                or (animal_id is not None and record.animal_id != animal_id)
            ):
                raise SpatialRuleViolation("The linked record is about another animal or farm")
        if meta.visit_id is not None:
            visit = await self.session.get(VetVisit, meta.visit_id)
            if visit is None or visit.farm_id != farm_id:
                raise SpatialRuleViolation("The linked visit belongs to another farm")


def document_read(document: Document, api_prefix: str) -> DocumentRead:
    base = f"{api_prefix}/documents/{document.id}"
    return DocumentRead(
        id=document.id,
        farm_id=document.farm_id,
        animal_id=document.animal_id,
        number=document.number,
        doc_type=document.doc_type,
        title=document.title,
        document_date=document.document_date,
        source=document.source,
        mime_type=document.mime_type,
        size_bytes=document.size_bytes,
        page_count=document.page_count,
        tags=list(document.tags or []),
        diagnosis_id=document.diagnosis_id,
        treatment_id=document.treatment_id,
        visit_id=document.visit_id,
        vaccination_id=document.vaccination_id,
        deworming_id=document.deworming_id,
        screening_id=document.screening_id,
        uploaded_by=document.uploaded_by,
        created_at=document.created_at,
        file_url=f"{base}/file",
        thumbnail_url=f"{base}/thumbnail" if document.thumbnail_path else None,
    )
