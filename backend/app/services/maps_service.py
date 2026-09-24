from __future__ import annotations

import asyncio
import json
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen

from app.core.config import get_settings
from app.core.exceptions import SpatialRuleViolation
from app.schemas.maps import MapSearchResponse, MapSearchResult


class MapsService:
    endpoint = "https://serpapi.com/search"

    async def search(self, query: str) -> MapSearchResponse:
        api_key = get_settings().SERPAPI_API_KEY
        if not api_key:
            raise SpatialRuleViolation("Maps search is not configured")
        payload = await asyncio.to_thread(self._request, query.strip(), api_key)
        return MapSearchResponse(results=self._results(payload))

    def _request(self, query: str, api_key: str) -> dict[str, Any]:
        parameters = urlencode({"engine": "google_maps", "q": query, "api_key": api_key})
        url = f"{self.endpoint}?{parameters}"
        try:
            with urlopen(url, timeout=12) as response:  # noqa: S310 - fixed HTTPS endpoint
                return json.loads(response.read().decode("utf-8"))
        except HTTPError as error:
            raise SpatialRuleViolation("Maps search provider rejected the request") from error
        except (URLError, TimeoutError, json.JSONDecodeError) as error:
            raise SpatialRuleViolation("Maps search provider is unavailable") from error

    @staticmethod
    def _results(payload: dict[str, Any]) -> list[MapSearchResult]:
        candidates = payload.get("local_results") or payload.get("places_results") or []
        if not candidates and isinstance(payload.get("place_results"), dict):
            candidates = [payload["place_results"]]
        results: list[MapSearchResult] = []
        for candidate in candidates:
            coordinates = candidate.get("gps_coordinates") or {}
            latitude = coordinates.get("latitude")
            longitude = coordinates.get("longitude")
            if not isinstance(latitude, (int, float)) or not isinstance(longitude, (int, float)):
                continue
            results.append(
                MapSearchResult(
                    name=str(candidate.get("title") or candidate.get("name") or "Map result"),
                    address=candidate.get("address"),
                    latitude=float(latitude),
                    longitude=float(longitude),
                )
            )
        return results[:10]
