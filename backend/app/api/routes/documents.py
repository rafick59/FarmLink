from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.core import media
from app.core.config import get_settings
from app.core.exceptions import FarmPulseError, FileTooLarge, ResourceNotFound, UnsupportedFile
from app.models.document import Document
from app.models.user import User
from app.schemas.document import DocumentMeta, DocumentRead
from app.services.document_service import DocumentService, document_read

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]
MAX_SCAN_PHOTOS = 20


def read_document(document: Document) -> DocumentRead:
    return document_read(document, get_settings().API_V1_PREFIX)


def _meta(
    doc_type: str,
    title: str,
    document_date: date | None,
    tags: str | None,
    diagnosis_id: UUID | None,
    treatment_id: UUID | None,
    visit_id: UUID | None,
    health_links: dict[str, UUID | None] | None = None,
) -> DocumentMeta:
    try:
        return DocumentMeta.model_validate(
            {
                "doc_type": doc_type,
                "title": title,
                "document_date": document_date,
                "tags": [tag for tag in (tags or "").split(",") if tag.strip()],
                "diagnosis_id": diagnosis_id,
                "treatment_id": treatment_id,
                "visit_id": visit_id,
                **(health_links or {}),
            }
        )
    except ValidationError as error:
        raise RequestValidationError(error.errors()) from error


async def _content(upload: UploadFile) -> bytes:
    """Read at most the allowed size: a bigger file is refused without reading it all."""
    limit = media.max_upload_bytes()
    content = await upload.read(limit + 1)
    if len(content) > limit:
        raise http_error(FileTooLarge(f"A file is {get_settings().MAX_UPLOAD_MB} MB at most"))
    if not content:
        raise http_error(UnsupportedFile("The file is empty"))
    return content


class MetaForm:
    """Document details sent as form fields next to the file."""

    def __init__(
        self,
        doc_type: Annotated[str, Form()],
        title: Annotated[str, Form()],
        document_date: Annotated[date | None, Form()] = None,
        tags: Annotated[str | None, Form(description="Comma separated")] = None,
        diagnosis_id: Annotated[UUID | None, Form()] = None,
        treatment_id: Annotated[UUID | None, Form()] = None,
        visit_id: Annotated[UUID | None, Form()] = None,
        vaccination_id: Annotated[UUID | None, Form()] = None,
        deworming_id: Annotated[UUID | None, Form()] = None,
        screening_id: Annotated[UUID | None, Form()] = None,
    ) -> None:
        self.meta = _meta(
            doc_type,
            title,
            document_date,
            tags,
            diagnosis_id,
            treatment_id,
            visit_id,
            {
                "vaccination_id": vaccination_id,
                "deworming_id": deworming_id,
                "screening_id": screening_id,
            },
        )


Meta = Annotated[MetaForm, Depends()]


# --- adding -------------------------------------------------------------------------------


@router.post(
    "/farms/{farm_id}/documents", response_model=DocumentRead, status_code=status.HTTP_201_CREATED
)
async def add_farm_document(
    farm_id: UUID,
    session: Session,
    user: CurrentUser,
    form: Meta,
    file: Annotated[UploadFile, File()],
    animal_id: Annotated[UUID | None, Form()] = None,
) -> DocumentRead:
    content = await _content(file)
    try:
        document = await DocumentService(session).add(farm_id, animal_id, form.meta, content, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return read_document(document)


@router.post(
    "/animals/{animal_id}/documents",
    response_model=DocumentRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_animal_document(
    animal_id: UUID,
    session: Session,
    user: CurrentUser,
    form: Meta,
    file: Annotated[UploadFile, File()],
) -> DocumentRead:
    content = await _content(file)
    service = DocumentService(session)
    try:
        animal = await service.members.get_animal(animal_id)
        document = await service.add(animal.farm_id, animal.id, form.meta, content, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return read_document(document)


@router.post(
    "/animals/{animal_id}/documents/scan",
    response_model=DocumentRead,
    status_code=status.HTTP_201_CREATED,
)
async def scan_animal_document(
    animal_id: UUID,
    session: Session,
    user: CurrentUser,
    form: Meta,
    photos: Annotated[list[UploadFile], File(description="1 to 20 photos, one per page")],
) -> DocumentRead:
    if not 1 <= len(photos) <= MAX_SCAN_PHOTOS:
        raise RequestValidationError(
            [
                {
                    "loc": ("body", "photos"),
                    "msg": f"Send 1 to {MAX_SCAN_PHOTOS} photos",
                    "type": "value_error",
                }
            ]
        )
    contents = [await _content(photo) for photo in photos]
    service = DocumentService(session)
    try:
        animal = await service.members.get_animal(animal_id)
        document = await service.add_scan(animal.farm_id, animal.id, form.meta, contents, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return read_document(document)


# --- reading ------------------------------------------------------------------------------


@router.get("/farms/{farm_id}/documents", response_model=list[DocumentRead])
async def list_farm_documents(
    farm_id: UUID,
    session: Session,
    user: CurrentUser,
    animal_id: UUID | None = None,
    doc_type: str | None = None,
    q: str | None = None,
) -> list[DocumentRead]:
    try:
        documents = await DocumentService(session).list(
            farm_id, user, animal_id=animal_id, doc_type=doc_type, search=q
        )
    except FarmPulseError as error:
        raise http_error(error) from error
    return [read_document(document) for document in documents]


@router.get("/animals/{animal_id}/documents", response_model=list[DocumentRead])
async def list_animal_documents(
    animal_id: UUID,
    session: Session,
    user: CurrentUser,
    doc_type: str | None = None,
    q: str | None = None,
) -> list[DocumentRead]:
    try:
        documents = await DocumentService(session).list_for_animal(
            animal_id, user, doc_type=doc_type, search=q
        )
    except FarmPulseError as error:
        raise http_error(error) from error
    return [read_document(document) for document in documents]


@router.get("/documents/{document_id}", response_model=DocumentRead)
async def get_document(document_id: UUID, session: Session, user: CurrentUser) -> DocumentRead:
    try:
        return read_document(await DocumentService(session).get(document_id, user))
    except FarmPulseError as error:
        raise http_error(error) from error


def _file(path: str, media_type: str, filename: str, download: bool) -> FileResponse:
    try:
        absolute = media.resolve(path)
    except media.InvalidFile as error:
        raise http_error(ResourceNotFound("File not found")) from error
    if not absolute.is_file():
        raise http_error(ResourceNotFound("The file is missing from the media folder"))
    return FileResponse(
        absolute,
        media_type=media_type,
        filename=filename,
        content_disposition_type="attachment" if download else "inline",
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"},
    )


@router.get("/documents/{document_id}/file")
async def document_file(
    document_id: UUID, session: Session, user: CurrentUser, download: bool = False
) -> FileResponse:
    try:
        document = await DocumentService(session).get(document_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    extension = media.EXTENSIONS[document.mime_type]
    return _file(document.file_path, document.mime_type, f"{document.number}.{extension}", download)


@router.get("/documents/{document_id}/thumbnail")
async def document_thumbnail(
    document_id: UUID, session: Session, user: CurrentUser
) -> FileResponse:
    try:
        document = await DocumentService(session).get(document_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    if document.thumbnail_path is None:
        raise http_error(ResourceNotFound("No preview for this document"))
    return _file(document.thumbnail_path, media.JPEG, f"{document.number}-apercu.jpg", False)


# --- changing -----------------------------------------------------------------------------


@router.patch("/documents/{document_id}", response_model=DocumentRead)
async def update_document(
    document_id: UUID, data: DocumentMeta, session: Session, user: CurrentUser
) -> DocumentRead:
    try:
        return read_document(await DocumentService(session).update(document_id, data, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: UUID, session: Session, user: CurrentUser) -> Response:
    try:
        await DocumentService(session).delete(document_id, user)
    except FarmPulseError as error:
        raise http_error(error) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)
