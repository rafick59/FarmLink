"""Family tree rules, checked against a real PostgreSQL/PostGIS database.

Runs only when TEST_DATABASE_URL points to a disposable database (never the farm's
database): it is migrated to head, and every test is rolled back at the end.
"""

from __future__ import annotations

import os
import subprocess
import sys
from collections.abc import AsyncIterator
from datetime import date
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.core.exceptions import SpatialRuleViolation
from app.models.animal import Animal
from app.models.farm import Farm
from app.models.user import User
from app.repositories.operations_repository import OperationsRepository
from app.schemas.livestock import (
    AncestorCreate,
    AnimalCreate,
    AnimalUpdate,
    BirthCreate,
    ParentInput,
)
from app.services.development_seed import (
    _ensure_development_livestock_data,
    _ensure_development_operations_data,
)
from app.services.livestock_service import LivestockService

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not set (disposable test database)"
)


@pytest.fixture(scope="module")
def migrated_database() -> None:
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=Path(__file__).resolve().parents[2],
        env={**os.environ, "DATABASE_URL": str(TEST_DATABASE_URL)},
        check=True,
    )


@pytest.fixture
async def context(migrated_database: None) -> AsyncIterator[tuple[AsyncSession, User]]:
    engine = create_async_engine(str(TEST_DATABASE_URL))
    async with engine.connect() as connection:
        transaction = await connection.begin()
        session = AsyncSession(
            bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False
        )
        await _ensure_development_operations_data(session)
        await _ensure_development_livestock_data(session)
        admin = User(
            email="pedigree-test@example.com",
            full_name="Pedigree test",
            hashed_password="not-used",
            is_active=True,
            is_superuser=True,
        )
        session.add(admin)
        await session.commit()
        yield session, admin
        await session.close()
        await transaction.rollback()
    await engine.dispose()


async def animal(session: AsyncSession, ear_tag: str) -> Animal:
    found = await session.scalar(select(Animal).where(Animal.ear_tag == ear_tag))
    assert found is not None
    return found


def collar(identifier: str) -> dict[str, str]:
    return {
        "device_identifier": identifier,
        "serial_number": f"SN-{identifier}",
        "device_model": "FarmLink collar",
        "firmware_version": "1.0.0",
    }


async def test_new_animal_is_registered_with_its_whole_known_lineage(
    context: tuple[AsyncSession, User],
) -> None:
    session, admin = context
    service = LivestockService(session)
    atlas = await animal(session, "CR-002")
    cows_before = await OperationsRepository(session).count_animals(species="COW")

    created = await service.create_animal(
        AnimalCreate.model_validate(
            {
                "farm_id": str(atlas.farm_id),
                "ear_tag": "CR-100",
                "species": "COW",
                "breed": "HOLSTEIN",
                "sex": "FEMALE",
                "birth_date": "2024-03-12",
                "weight": 380,
                "father": {"existing_id": str(atlas.id)},
                "mother": {
                    "new": {
                        "name": "Rosa",
                        "breed": "HOLSTEIN",
                        "birth_date": "2019-02-01",
                        "mother": {"new": {"name": "Grand-mère Rosa"}},
                        "father": {"new": {"ear_tag": "IA-HOL-777", "name": "Taureau IA"}},
                    }
                },
                "esp32": collar("esp32-cr-100"),
            }
        ),
        admin,
    )

    assert created.origin == "ACQUIRED"
    assert created.father_id == atlas.id
    mother = await animal(session, (await session.get(Animal, created.mother_id)).ear_tag)
    assert (mother.origin, mother.sex, mother.species) == ("ANCESTOR", "FEMALE", "COW")
    grandfather = await animal(session, "IA-HOL-777")
    assert mother.father_id == grandfather.id and grandfather.sex == "MALE"

    herd = {item.ear_tag for item in await service.list_animals(admin)}
    assert "CR-100" in herd and "IA-HOL-777" not in herd
    everyone = {item.ear_tag for item in await service.list_animals(admin, include_ancestors=True)}
    assert "IA-HOL-777" in everyone
    # Only the new herd animal is counted, never its pedigree-only ancestors.
    assert await OperationsRepository(session).count_animals(species="COW") == cows_before + 1

    family = await service.get_family(created.id, admin)
    assert {member.name for member in family.members} >= {
        "Rosa",
        "Grand-mère Rosa",
        "Taureau IA",
        "Atlas",
    }


async def test_birth_on_the_farm_without_a_collar_joins_the_mothers_family(
    context: tuple[AsyncSession, User],
) -> None:
    session, admin = context
    service = LivestockService(session)
    bella = await animal(session, "CR-001")
    atlas = await animal(session, "CR-002")

    calf = await service.create_birth(
        BirthCreate(
            mother_id=bella.id,
            father=ParentInput(existing_id=atlas.id),
            ear_tag="CR-200",
            name="Petit",
            sex="MALE",
            breed="CROISEE",
            birth_date=date(2026, 9, 1),
        ),
        admin,
    )

    assert (calf.origin, calf.species, calf.farm_id) == ("BORN_ON_FARM", "COW", bella.farm_id)
    assert calf.esp32_device is None
    family = await service.get_family(bella.id, admin)
    assert calf.id in {member.id for member in family.members}


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"mother": {"existing_id": "CR-002"}}, "mother must be a female"),
        ({"father": {"existing_id": "OTHER-FARM-BULL"}}, "same farm"),
        ({"mother": {"new": {"name": "Too young", "birth_date": "2025-01-01"}}}, "born before"),
    ],
)
async def test_invalid_parents_are_refused(
    context: tuple[AsyncSession, User], change: dict, message: str
) -> None:
    session, admin = context
    service = LivestockService(session)
    bella = await animal(session, "CR-001")
    # A bull living on another farm: right species and sex for a father, wrong farm.
    other_farm = await session.scalar(select(Farm.id).where(Farm.id != bella.farm_id).limit(1))
    session.add(
        Animal(
            farm_id=other_farm,
            ear_tag="OTHER-FARM-BULL",
            species="COW",
            sex="MALE",
            status="ACTIVE",
        )
    )
    await session.commit()
    for parent in change.values():
        if "existing_id" in parent:
            parent["existing_id"] = str((await animal(session, parent["existing_id"])).id)
    await service.update_animal(bella.id, AnimalUpdate(birth_date=date(2024, 6, 1)), admin)

    with pytest.raises(SpatialRuleViolation, match=message):
        await service.update_animal(bella.id, AnimalUpdate.model_validate(change), admin)


async def test_an_animal_can_never_become_its_own_ancestor(
    context: tuple[AsyncSession, User],
) -> None:
    session, admin = context
    service = LivestockService(session)
    bella = await animal(session, "CR-001")
    # A refused change rolls the session back; keep plain ids, not expired ORM objects.
    bella_id = bella.id
    daughter = await service.create_birth(
        BirthCreate(
            mother_id=bella_id,
            ear_tag="CR-300",
            sex="FEMALE",
            breed="HOLSTEIN",
            birth_date=date(2026, 8, 1),
        ),
        admin,
    )

    with pytest.raises(SpatialRuleViolation, match="own ancestor"):
        await service.update_animal(
            bella_id,
            AnimalUpdate(mother=ParentInput(existing_id=daughter.id)),
            admin,
        )
    # A new ancestor whose own mother is the daughter would also close a loop.
    await session.refresh(admin)
    with pytest.raises(SpatialRuleViolation, match="own ancestor"):
        await service.update_animal(
            bella_id,
            AnimalUpdate(
                father=ParentInput(
                    new=AncestorCreate(name="Loop", mother=ParentInput(existing_id=daughter.id))
                )
            ),
            admin,
        )


async def test_a_birth_needs_a_farm_mother(context: tuple[AsyncSession, User]) -> None:
    session, admin = context
    service = LivestockService(session)
    bella = await animal(session, "CR-001")
    await service.update_animal(
        bella.id, AnimalUpdate(mother=ParentInput(new=AncestorCreate(name="Old cow"))), admin
    )
    ancestor = await animal(session, (await session.get(Animal, bella.mother_id)).ear_tag)

    with pytest.raises(SpatialRuleViolation, match="farm animal"):
        await service.create_birth(
            BirthCreate(
                mother_id=ancestor.id,
                ear_tag="CR-400",
                sex="FEMALE",
                breed="HOLSTEIN",
                birth_date=date(2026, 9, 1),
            ),
            admin,
        )
