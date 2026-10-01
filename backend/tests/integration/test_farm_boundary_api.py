"""The farm's outline: only the platform administrator redraws it, and it must still
cover every zone of the farm."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


async def outline(db: AsyncSession, farm_id, grow: float) -> dict:
    """The farm's bounding box, grown (or shrunk) by `grow` degrees, as a GeoJSON polygon."""
    box = (
        await db.execute(
            text(
                "SELECT ST_XMin(boundary::box2d), ST_YMin(boundary::box2d), "
                "ST_XMax(boundary::box2d), ST_YMax(boundary::box2d) FROM farms WHERE id = :id"
            ),
            {"id": farm_id},
        )
    ).one()
    west, south, east, north = box[0] - grow, box[1] - grow, box[2] + grow, box[3] + grow
    ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
    return {"type": "Polygon", "coordinates": [ring]}


async def test_the_administrator_redraws_the_outline(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    admin = await make_user(superuser=True)
    bigger = await outline(db, setting.home.id, 0.001)
    response = await api.put(f"/farms/{setting.home.id}/boundary", json=bigger, headers=auth(admin))
    assert response.status_code == 200, response.text
    first = response.json()["boundary"]["coordinates"][0][0]
    assert first == pytest.approx(bigger["coordinates"][0][0], abs=1e-9)
    assert response.json()["area_hectares"] > 0


async def test_the_owner_cannot_redraw_it(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    bigger = await outline(db, setting.home.id, 0.001)
    response = await api.put(f"/farms/{setting.home.id}/boundary", json=bigger, headers=auth(owner))
    assert response.status_code == 403


async def test_an_outline_leaving_a_zone_outside_is_refused(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    admin = await make_user(superuser=True)
    # The check is a deferred database trigger (run at the real commit); the tests' session is
    # rolled back instead of committed, so the constraints are made to run at once here.
    await db.execute(text("SET CONSTRAINTS ALL IMMEDIATE"))
    # A small square far away: the farm's zones would no longer be inside.
    far = {
        "type": "Polygon",
        "coordinates": [[[0.0, 0.0], [0.001, 0.0], [0.001, 0.001], [0.0, 0.001], [0.0, 0.0]]],
    }
    response = await api.put(f"/farms/{setting.home.id}/boundary", json=far, headers=auth(admin))
    assert response.status_code == 422
    assert "cover every zone" in response.json()["detail"]
