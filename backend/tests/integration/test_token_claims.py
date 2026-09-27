"""The session token carries the farms and roles, for the other farm services."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_token
from app.services.auth_service import AuthService
from tests.integration.conftest import MakeUser, Setting, requires_database

pytestmark = requires_database


async def test_the_token_lists_the_active_farms_and_roles(
    db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    claims = decode_token((await AuthService(db).issue_token_pair(owner)).access_token)
    assert claims["platform_admin"] is False
    assert claims["farms"] == [{"farm_id": str(setting.home.id), "role": "FARM_OWNER"}]
    assert claims["iss"] == "farmlink"

    admin = await make_user(superuser=True)
    assert decode_token((await AuthService(db).issue_token_pair(admin)).access_token)[
        "platform_admin"
    ]
