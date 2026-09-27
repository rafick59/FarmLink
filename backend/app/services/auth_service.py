from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions import is_system_administrator
from app.core.security import create_access_token, create_refresh_token, verify_password
from app.models.farm import UserFarmPermission
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import TokenPair


class AuthService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.users = UserRepository(session)

    async def authenticate_user(self, email: str, password: str) -> User | None:
        user = await self.users.get_by_email(email.lower())
        if user is None or not verify_password(password, user.hashed_password):
            return None
        if not user.is_active:
            return None
        return user

    async def issue_token_pair(self, user: User) -> TokenPair:
        """The session: the farms and roles are in the token, for the other farm
        services (cameras…) which only check its signature."""
        role_names = [role.name for role in user.roles]
        subject = str(user.id)
        claims = {
            "roles": role_names,
            "platform_admin": is_system_administrator(user),
            "farms": await self.farm_claims(user),
        }
        return TokenPair(
            access_token=create_access_token(subject, claims),
            refresh_token=create_refresh_token(subject),
        )

    async def farm_claims(self, user: User) -> list[dict[str, str]]:
        rows = await self.session.execute(
            select(UserFarmPermission.farm_id, UserFarmPermission.role_name)
            .where(
                UserFarmPermission.user_id == user.id,
                UserFarmPermission.active.is_(True),
                UserFarmPermission.can_view.is_(True),
            )
            .order_by(UserFarmPermission.farm_id)
        )
        return [{"farm_id": str(farm_id), "role": role} for farm_id, role in rows.all()]
