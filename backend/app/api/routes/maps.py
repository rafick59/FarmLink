from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies import require_system_admin
from app.core.exceptions import SpatialRuleViolation
from app.models.user import User
from app.schemas.maps import MapSearchResponse
from app.services.maps_service import MapsService

router = APIRouter()


@router.get("/search", response_model=MapSearchResponse)
async def search_maps(
    query: Annotated[str, Query(min_length=2, max_length=240)],
    _administrator: Annotated[User, Depends(require_system_admin)],
) -> MapSearchResponse:
    try:
        return await MapsService().search(query)
    except SpatialRuleViolation as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
