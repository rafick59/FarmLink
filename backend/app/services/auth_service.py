from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, create_refresh_token, verify_password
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

    def issue_token_pair(self, user: User) -> TokenPair:
        role_names = [role.name for role in user.roles]
        subject = str(user.id)
        return TokenPair(
            access_token=create_access_token(subject, {"roles": role_names}),
            refresh_token=create_refresh_token(subject),
        )
