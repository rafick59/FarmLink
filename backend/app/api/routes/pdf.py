"""Generate a PDF and save it as a document; the response is that document."""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_async_session, get_current_user
from app.api.errors import http_error
from app.api.routes.documents import read_document
from app.core.exceptions import FarmPulseError
from app.models.user import User
from app.schemas.document import DocumentRead
from app.services.pdf_service import PdfService

router = APIRouter()

Session = Annotated[AsyncSession, Depends(get_async_session)]
CurrentUser = Annotated[User, Depends(get_current_user)]
CREATED: dict[str, Any] = {"response_model": DocumentRead, "status_code": status.HTTP_201_CREATED}


@router.post("/animals/{animal_id}/pdf/record", **CREATED)
async def animal_record_pdf(animal_id: UUID, session: Session, user: CurrentUser) -> DocumentRead:
    try:
        return read_document(await PdfService(session).animal_record(animal_id, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/animals/{animal_id}/pdf/health-book", **CREATED)
async def health_book_pdf(animal_id: UUID, session: Session, user: CurrentUser) -> DocumentRead:
    try:
        return read_document(await PdfService(session).health_book(animal_id, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/animals/{animal_id}/treatments/{treatment_id}/pdf/prescription", **CREATED)
async def prescription_pdf(
    animal_id: UUID, treatment_id: UUID, session: Session, user: CurrentUser
) -> DocumentRead:
    try:
        return read_document(await PdfService(session).prescription(animal_id, treatment_id, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/farms/{farm_id}/pdf/withdrawals", **CREATED)
async def withdrawals_pdf(
    farm_id: UUID, session: Session, user: CurrentUser, day: date | None = None
) -> DocumentRead:
    try:
        return read_document(await PdfService(session).withdrawals(farm_id, user, day))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/farms/{farm_id}/pdf/monthly-report", **CREATED)
async def monthly_report_pdf(
    farm_id: UUID,
    session: Session,
    user: CurrentUser,
    month: Annotated[str, Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$", description="YYYY-MM")],
) -> DocumentRead:
    try:
        return read_document(await PdfService(session).monthly_report(farm_id, month, user))
    except FarmPulseError as error:
        raise http_error(error) from error


@router.post("/farms/{farm_id}/vet-visits/{visit_id}/pdf/report", **CREATED)
async def visit_report_pdf(
    farm_id: UUID, visit_id: UUID, session: Session, user: CurrentUser
) -> DocumentRead:
    try:
        return read_document(await PdfService(session).visit_report(farm_id, visit_id, user))
    except FarmPulseError as error:
        raise http_error(error) from error
