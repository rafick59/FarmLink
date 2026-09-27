from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import case, func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import (
    Conflict,
    PermissionDenied,
    ResourceNotFound,
    SpatialRuleViolation,
)
from app.core.permissions import (
    FARM_OWNER,
    SYSTEM_ADMIN,
    apply_role_profile,
    can_invite_farm_member,
    farm_role_profile,
    is_system_administrator,
)
from app.core.security import get_password_hash
from app.models.business import Alert
from app.models.farm import Farm, UserFarmPermission
from app.models.invitation import FarmInvitation
from app.models.user import User
from app.repositories.farm_permission_repository import FarmPermissionRepository
from app.repositories.role_repository import RoleRepository
from app.repositories.user_repository import UserRepository
from app.schemas.invitation import (
    InvitationAccept,
    InvitationAccepted,
    InvitationCreate,
    InvitationCreated,
    InvitationPending,
    InvitationPreview,
    MyFarmRead,
)
from app.services.audit import record_action
from app.services.auth_service import AuthService

# No 0/O or 1/I: the code is often read aloud or typed on a phone.
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 12
OPEN_ALERT_STATUSES = ("ACTIVE", "IN_PROGRESS")
INVALID_INVITATION = "Invitation not found or expired"


def generate_code() -> str:
    raw = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
    return "-".join(raw[index : index + 4] for index in range(0, CODE_LENGTH, 4))


def hash_code(code: str) -> str:
    normalized = "".join(character for character in code.upper() if character.isalnum())
    return hashlib.sha256(normalized.encode()).hexdigest()


class InvitationService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.permissions = FarmPermissionRepository(session)
        self.roles = RoleRepository(session)
        self.users = UserRepository(session)

    async def create(self, farm_id: UUID, data: InvitationCreate, actor: User) -> InvitationCreated:
        if await self.session.get(Farm, farm_id) is None:
            raise ResourceNotFound("Farm not found")
        if not is_system_administrator(actor):
            membership = await self.permissions.get_assignment(actor.id, farm_id)
            if membership is None or not membership.active:
                raise PermissionDenied("You are not assigned to this farm")
            if not can_invite_farm_member(membership.role_name, data.role_name):
                raise PermissionDenied("You cannot invite this role to the selected farm")

        days = data.expires_in_days or get_settings().INVITATION_EXPIRE_DAYS
        code = generate_code()
        invitation = FarmInvitation(
            farm_id=farm_id,
            role_name=data.role_name,
            code_hash=hash_code(code),
            expires_at=datetime.now(timezone.utc) + timedelta(days=days),
            created_by=actor.id,
        )
        self.session.add(invitation)
        await record_action(
            self.session,
            actor=actor,
            farm_id=farm_id,
            action="invitation.created",
            resource_type="invitation",
            resource_id=invitation.id,
            details={"member_role": data.role_name},
        )
        await self.session.commit()
        return InvitationCreated(
            id=invitation.id,
            farm_id=farm_id,
            role_name=invitation.role_name,
            code=code,
            accept_path=f"/invitation/{code}",
            expires_at=invitation.expires_at,
        )

    async def pending(self, farm_id: UUID) -> list[InvitationPending]:
        statement = (
            select(FarmInvitation)
            .where(
                FarmInvitation.farm_id == farm_id,
                FarmInvitation.used_at.is_(None),
                FarmInvitation.expires_at > func.now(),
            )
            .order_by(FarmInvitation.created_at.desc())
        )
        return [
            InvitationPending(
                id=invitation.id,
                role_name=invitation.role_name,
                expires_at=invitation.expires_at,
                created_at=invitation.created_at,
            )
            for invitation in await self.session.scalars(statement)
        ]

    async def revoke(self, farm_id: UUID, invitation_id: UUID, actor: User | None = None) -> None:
        invitation = await self.session.get(FarmInvitation, invitation_id)
        if invitation is None or invitation.farm_id != farm_id or invitation.used_at is not None:
            raise ResourceNotFound("Invitation not found")
        await record_action(
            self.session,
            actor=actor,
            farm_id=farm_id,
            action="invitation.revoked",
            resource_type="invitation",
            resource_id=invitation.id,
            details={"member_role": invitation.role_name},
        )
        await self.session.delete(invitation)
        await self.session.commit()

    async def preview(self, code: str) -> InvitationPreview:
        invitation = await self._usable(code)
        farm = await self.session.get(Farm, invitation.farm_id)
        assert farm is not None  # cascade: an invitation never outlives its farm
        return InvitationPreview(
            farm_id=farm.id,
            farm_name=farm.name,
            role_name=invitation.role_name,
            expires_at=invitation.expires_at,
        )

    async def accept(
        self, code: str, data: InvitationAccept, current_user: User | None
    ) -> InvitationAccepted:
        invitation = await self._usable(code, lock=True)
        farm = await self.session.get(Farm, invitation.farm_id)
        assert farm is not None

        user = current_user or await self._create_account(data)
        membership = await self.permissions.get_assignment(user.id, farm.id)
        if membership is not None and membership.active:
            raise Conflict("You are already a member of this farm")

        profile = farm_role_profile(invitation.role_name)
        if membership is None:
            membership = UserFarmPermission(user_id=user.id, farm_id=farm.id)
            self.session.add(membership)
        apply_role_profile(membership, profile)
        membership.active = True
        membership.invited_by = invitation.created_by
        membership.joined_at = datetime.now(timezone.utc)

        role = (await self.roles.ensure_many([profile.role_name]))[0]
        if not any(existing.id == role.id for existing in user.roles):
            user.roles.append(role)
        if profile.role_name == FARM_OWNER:
            farm.owner_id = user.id
            farm.owner_name = user.full_name

        invitation.used_by = user.id
        invitation.used_at = datetime.now(timezone.utc)
        await record_action(
            self.session,
            actor=user,
            farm_id=farm.id,
            action="invitation.accepted",
            resource_type="member",
            resource_id=user.id,
            details={"member": user.full_name, "member_role": profile.role_name},
        )
        await self.session.commit()

        tokens = (
            None
            if current_user is not None
            else await AuthService(self.session).issue_token_pair(user)
        )
        return InvitationAccepted(
            farm_id=farm.id, farm_name=farm.name, role_name=profile.role_name, tokens=tokens
        )

    async def my_farms(self, user: User) -> list[MyFarmRead]:
        open_alerts = (
            select(
                Alert.farm_id,
                func.count().label("open_alerts"),
                func.count(case((Alert.severity == "CRITICAL", 1))).label("critical_alerts"),
            )
            .where(Alert.status.in_(OPEN_ALERT_STATUSES))
            .group_by(Alert.farm_id)
            .subquery()
        )
        if is_system_administrator(user):
            statement = select(Farm, literal(SYSTEM_ADMIN), open_alerts)
        else:
            statement = select(Farm, UserFarmPermission.role_name, open_alerts).join(
                UserFarmPermission,
                (UserFarmPermission.farm_id == Farm.id)
                & (UserFarmPermission.user_id == user.id)
                & UserFarmPermission.active.is_(True)
                & UserFarmPermission.can_view.is_(True),
            )
        statement = statement.outerjoin(open_alerts, open_alerts.c.farm_id == Farm.id).where(
            Farm.status != "archived"
        )
        rows = (await self.session.execute(statement)).all()
        farms = [
            MyFarmRead(
                farm_id=row[0].id,
                name=row[0].name,
                code=row[0].code,
                role_name=row[1],
                open_alerts=row.open_alerts or 0,
                critical_alerts=row.critical_alerts or 0,
            )
            for row in rows
        ]
        return sorted(farms, key=lambda farm: (-farm.critical_alerts, -farm.open_alerts, farm.name))

    async def _usable(self, code: str, *, lock: bool = False) -> FarmInvitation:
        statement = select(FarmInvitation).where(
            FarmInvitation.code_hash == hash_code(code),
            FarmInvitation.used_at.is_(None),
            FarmInvitation.expires_at > func.now(),
        )
        if lock:
            statement = statement.with_for_update()
        invitation = await self.session.scalar(statement)
        if invitation is None:
            raise ResourceNotFound(INVALID_INVITATION)
        return invitation

    async def _create_account(self, data: InvitationAccept) -> User:
        if not (data.full_name and data.email and data.password):
            raise SpatialRuleViolation(
                "Sign in, or give your name, email address and password to create your account"
            )
        if await self.users.get_by_email(data.email) is not None:
            raise Conflict(
                "An account already exists with this email address. "
                "Sign in, then accept the invitation."
            )
        user = User(
            email=data.email.lower(),
            full_name=data.full_name.strip(),
            hashed_password=get_password_hash(data.password),
            phone=data.phone.strip() if data.phone else None,
            is_active=True,
            is_superuser=False,
            roles=[],
        )
        await self.users.add(user)
        return user
