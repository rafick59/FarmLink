from __future__ import annotations

from pydantic import BaseModel, Field


class MapSearchResult(BaseModel):
    name: str
    address: str | None = None
    latitude: float
    longitude: float


class MapSearchResponse(BaseModel):
    results: list[MapSearchResult]


class MapSearchQuery(BaseModel):
    query: str = Field(min_length=2, max_length=240)
