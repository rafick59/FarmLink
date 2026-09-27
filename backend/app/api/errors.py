from __future__ import annotations

from fastapi import HTTPException, status

from app.core.exceptions import (
    Conflict,
    FarmPulseError,
    FileTooLarge,
    PermissionDenied,
    ResourceNotFound,
    ServiceUnavailable,
    SpatialRuleViolation,
    UnsupportedFile,
)
from app.pdf.renderer import PdfUnavailable

_STATUS_CODES: dict[type[FarmPulseError], int] = {
    ResourceNotFound: status.HTTP_404_NOT_FOUND,
    PermissionDenied: status.HTTP_403_FORBIDDEN,
    Conflict: status.HTTP_409_CONFLICT,
    SpatialRuleViolation: 422,
    UnsupportedFile: status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
    FileTooLarge: 413,
    PdfUnavailable: status.HTTP_503_SERVICE_UNAVAILABLE,
    ServiceUnavailable: status.HTTP_503_SERVICE_UNAVAILABLE,
}


def http_error(error: FarmPulseError) -> HTTPException:
    """Translate a domain error into its HTTP response."""
    return HTTPException(
        status_code=_STATUS_CODES.get(type(error), status.HTTP_400_BAD_REQUEST),
        detail=str(error),
    )
