"""Shared fixtures for tests that need a real PostgreSQL/PostGIS database.

They run only when TEST_DATABASE_URL points to a disposable database (never the
farm's database): it is migrated to head, and every test is rolled back at the end.
"""

from __future__ import annotations

import os
import subprocess
import sys
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.api.dependencies import get_async_session
from app.core.permissions import apply_role_profile, farm_role_profile
from app.core.security import create_access_token
from app.main import app
from app.models.animal import Animal, Esp32Device
from app.models.business import Alert
from app.models.farm import Farm, UserFarmPermission
from app.models.user import User
from app.models.zone import FarmZone
from app.repositories.role_repository import RoleRepository
from app.services.development_seed import (
    _ensure_development_livestock_data,
    _ensure_development_operations_data,
)

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
requires_database = pytest.mark.skipif(
    not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not set (disposable test database)"
)

MakeUser = Callable[..., Awaitable[User]]


@pytest.fixture(scope="session")
def migrated_database() -> None:
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=Path(__file__).resolve().parents[2],
        env={**os.environ, "DATABASE_URL": str(TEST_DATABASE_URL)},
        check=True,
    )


@pytest.fixture
async def db(migrated_database: None) -> AsyncIterator[AsyncSession]:
    """Seeded session whose changes are all rolled back after the test."""
    engine = create_async_engine(str(TEST_DATABASE_URL))
    async with engine.connect() as connection:
        transaction = await connection.begin()
        session = AsyncSession(
            bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False
        )
        await _ensure_development_operations_data(session)
        await _ensure_development_livestock_data(session)
        await session.commit()
        yield session
        await session.close()
        await transaction.rollback()
    await engine.dispose()


@pytest.fixture
async def farms(db: AsyncSession) -> tuple[Farm, Farm]:
    """Two seeded farms: the one under test and « another farm »."""
    home = await db.scalar(select(Farm).where(Farm.code == "NVF-001"))
    other = await db.scalar(select(Farm).where(Farm.code == "LSP-002"))
    assert home is not None and other is not None
    return home, other


@pytest.fixture
def make_user(db: AsyncSession) -> MakeUser:
    """Create an account, optionally member of a farm with a farm role."""

    async def factory(
        role_name: str | None = None,
        farm: Farm | None = None,
        *,
        superuser: bool = False,
        email: str | None = None,
    ) -> User:
        user = User(
            email=email or f"{uuid4().hex[:12]}@test.farmpulse",
            full_name="Test user",
            hashed_password="not-used",
            is_active=True,
            is_superuser=superuser,
            roles=[],
        )
        db.add(user)
        await db.flush()
        if role_name is not None and farm is not None:
            profile = farm_role_profile(role_name)
            member = UserFarmPermission(user_id=user.id, farm_id=farm.id)
            apply_role_profile(member, profile)
            db.add(member)
            user.roles.append((await RoleRepository(db).ensure_many([role_name]))[0])
        await db.commit()
        return user

    return factory


@dataclass
class Setting:
    home: Farm
    other: Farm
    animal: Animal
    device: Esp32Device
    zone: FarmZone
    alert: Alert


@pytest.fixture
async def setting(db: AsyncSession) -> Setting:
    device = await db.scalar(
        select(Esp32Device).where(Esp32Device.animal_id.is_not(None)).order_by(Esp32Device.id)
    )
    assert device is not None and device.animal_id is not None
    animal = await db.get(Animal, device.animal_id)
    home = await db.get(Farm, device.farm_id)
    other = await db.scalar(select(Farm).where(Farm.id != device.farm_id).order_by(Farm.code))
    zone = await db.scalar(select(FarmZone).where(FarmZone.farm_id == device.farm_id))
    assert animal is not None and home is not None and other is not None and zone is not None
    alert = Alert(
        farm_id=home.id,
        animal_id=animal.id,
        alert_type="TEST",
        severity="WARNING",
        title="Matrice",
        occurred_at=datetime.now(timezone.utc),
    )
    db.add(alert)
    await db.commit()
    return Setting(home, other, animal, device, zone, alert)


def auth(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(str(user.id))}"}


@pytest.fixture
async def api(db: AsyncSession) -> AsyncIterator[AsyncClient]:
    """HTTP client on the real application, sharing the test's rolled-back session."""

    async def session_override() -> AsyncIterator[AsyncSession]:
        yield db

    app.dependency_overrides[get_async_session] = session_override
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test/api/v1"
    ) as client:
        yield client
    app.dependency_overrides.pop(get_async_session, None)
