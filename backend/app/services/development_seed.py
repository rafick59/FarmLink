from __future__ import annotations

import json
import logging
from datetime import datetime, timezone

from geoalchemy2.functions import ST_GeomFromGeoJSON, ST_SetSRID
from sqlalchemy import select

from app.core.config import get_settings
from app.core.permissions import (
    FARM_MANAGER,
    FARM_OWNER,
    FARM_WORKER,
    SYSTEM_ADMIN,
    VETERINARIAN,
    farm_role_profile,
)
from app.core.security import get_password_hash
from app.database.session import async_session
from app.models.animal import Animal, Esp32Device
from app.models.business import Alert
from app.models.farm import Farm, UserFarmPermission
from app.models.infrastructure import (
    DeviceStatus,
    DeviceType,
    InfrastructureDevice,
    LoRaGateway,
)
from app.models.user import User
from app.models.zone import FarmZone
from app.repositories.role_repository import RoleRepository
from app.repositories.user_repository import UserRepository

logger = logging.getLogger(__name__)


DEMO_BOUNDARIES = [
    [[[10.125, 36.780], [10.140, 36.780], [10.140, 36.795], [10.125, 36.795], [10.125, 36.780]]],
    [[[10.150, 36.780], [10.165, 36.780], [10.165, 36.795], [10.150, 36.795], [10.150, 36.780]]],
    [[[10.175, 36.780], [10.190, 36.780], [10.190, 36.795], [10.175, 36.795], [10.175, 36.780]]],
]


def _demo_boundary(index: int):
    geojson = {"type": "Polygon", "coordinates": DEMO_BOUNDARIES[index]}
    return ST_SetSRID(ST_GeomFromGeoJSON(json.dumps(geojson)), 4326)


async def ensure_development_administrator() -> None:
    """Create the local-only administrator once the development database is available."""
    settings = get_settings()
    if (
        settings.APP_ENV != "development"
        or not settings.DEVELOPMENT_ADMIN_EMAIL
        or not settings.DEVELOPMENT_ADMIN_PASSWORD
    ):
        return

    email = settings.DEVELOPMENT_ADMIN_EMAIL.lower()
    async with async_session() as session:
        users = UserRepository(session)
        roles = RoleRepository(session)
        system_admin_role = (await roles.ensure_many([SYSTEM_ADMIN]))[0]
        existing_administrator = await users.get_by_email(email)
        if existing_administrator is not None:
            existing_administrator.hashed_password = get_password_hash(
                settings.DEVELOPMENT_ADMIN_PASSWORD
            )
            existing_administrator.is_active = True
            existing_administrator.is_superuser = True
            if not any(role.id == system_admin_role.id for role in existing_administrator.roles):
                existing_administrator.roles.append(system_admin_role)
        else:
            administrator = User(
                email=email,
                full_name="FarmPulse Administrator",
                hashed_password=get_password_hash(settings.DEVELOPMENT_ADMIN_PASSWORD),
                is_active=True,
                is_superuser=True,
                roles=[system_admin_role],
            )
            await users.add(administrator)
            logger.info("Created local development administrator: %s", email)

        await _ensure_development_operations_data(session)
        await _ensure_development_livestock_data(session)
        await _ensure_development_farm_members(session, settings.DEVELOPMENT_ADMIN_PASSWORD)
        await session.commit()


async def _ensure_development_operations_data(session) -> None:
    existing_farms = list(await session.scalars(select(Farm)))
    if not existing_farms:
        existing_farms = [
            Farm(
                name="North Valley Farm",
                code="NVF-001",
                owner_name="FarmPulse Demo",
                status="active",
                boundary=_demo_boundary(0),
            ),
            Farm(
                name="Lakeside Pastures",
                code="LSP-002",
                owner_name="FarmPulse Demo",
                status="active",
                boundary=_demo_boundary(1),
            ),
            Farm(
                name="Cedar Ridge Farm",
                code="CRF-003",
                owner_name="FarmPulse Demo",
                status="active",
                boundary=_demo_boundary(2),
            ),
        ]
        session.add_all(existing_farms)
        await session.flush()

    zones = list(await session.scalars(select(FarmZone)))
    zone_by_farm = {zone.farm_id: zone for zone in zones}
    demo_index_by_code = {"NVF-001": 0, "LSP-002": 1, "CRF-003": 2}
    for farm in existing_farms:
        if farm.id not in zone_by_farm:
            zone = FarmZone(
                farm_id=farm.id,
                name="Main operating zone",
                code=f"{farm.code}-MAIN",
                zone_type="OTHER",
                boundary=_demo_boundary(demo_index_by_code.get(farm.code, 0)),
            )
            session.add(zone)
            await session.flush()
            zone_by_farm[farm.id] = zone

    lora_gateways = list(await session.scalars(select(LoRaGateway)))
    lora_by_farm = {gateway.farm_id: gateway for gateway in lora_gateways}
    now = datetime.now(timezone.utc)
    for farm in existing_farms:
        if farm.id not in lora_by_farm:
            gateway = LoRaGateway(
                farm_id=farm.id,
                zone_id=zone_by_farm[farm.id].id,
                name=f"{farm.name} LoRa",
                hardware_id=f"lora-{farm.code.lower()}",
                status=DeviceStatus.ONLINE.value,
                last_seen_at=now,
            )
            session.add(gateway)
            await session.flush()
            lora_gateways.append(gateway)

    existing_device = await session.scalar(select(InfrastructureDevice.id).limit(1))
    if existing_device is not None:
        return

    session.add_all(
        [
            InfrastructureDevice(
                farm_id=existing_farms[0].id,
                name="North Collar A1",
                device_type=DeviceType.ESP32.value,
                status=DeviceStatus.ONLINE.value,
                last_seen_at=now,
            ),
            InfrastructureDevice(
                farm_id=existing_farms[0].id,
                name="North Sensor A1",
                device_type=DeviceType.ESP32.value,
                status=DeviceStatus.ONLINE.value,
                last_seen_at=now,
            ),
            InfrastructureDevice(
                farm_id=existing_farms[2].id,
                name="Cedar Sensor B2",
                device_type=DeviceType.SENSOR_NODE.value,
                status=DeviceStatus.MAINTENANCE.value,
                last_seen_at=None,
            ),
        ]
    )


async def _ensure_development_farm_members(session, password: str) -> None:
    """Create local-only accounts that demonstrate farm-scoped access."""
    farms = list(await session.scalars(select(Farm).order_by(Farm.code)))
    if len(farms) < 3:
        return

    farm_by_code = {farm.code: farm for farm in farms}
    members = [
        ("owner@farmpulse.dev", "FarmPulse Demo Owner", FARM_OWNER, "NVF-001"),
        ("manager@farmpulse.dev", "FarmPulse Demo Manager", FARM_MANAGER, "LSP-002"),
        ("employee@farmpulse.dev", "FarmPulse Demo Employee", FARM_WORKER, "CRF-003"),
        ("vet@farmpulse.dev", "FarmPulse Demo Veterinarian", VETERINARIAN, "CRF-003"),
    ]
    users = UserRepository(session)
    roles = RoleRepository(session)
    for email, full_name, role_name, farm_code in members:
        farm = farm_by_code.get(farm_code)
        if farm is None:
            continue
        role = (await roles.ensure_many([role_name]))[0]
        user = await users.get_by_email(email)
        if user is None:
            user = User(
                email=email,
                full_name=full_name,
                hashed_password=get_password_hash(password),
                is_active=True,
                is_superuser=False,
                roles=[role],
            )
            await users.add(user)
        elif not any(existing_role.id == role.id for existing_role in user.roles):
            user.roles.append(role)

        profile = farm_role_profile(role_name)
        assignment = await session.scalar(
            select(UserFarmPermission).where(
                UserFarmPermission.user_id == user.id,
            )
        )
        if assignment is None:
            assignment = UserFarmPermission(
                user_id=user.id, farm_id=farm.id, role_name=profile.role_name
            )
            session.add(assignment)
        assignment.role_name = profile.role_name
        assignment.can_view = profile.can_view
        assignment.can_manage_farm = profile.can_manage_farm
        assignment.can_manage_users = profile.can_manage_users
        assignment.can_manage_infrastructure = profile.can_manage_infrastructure
        assignment.can_create_zones = profile.can_create_zones
        assignment.can_manage_animals = profile.can_manage_animals
        assignment.can_record_animal_data = profile.can_record_animal_data
        assignment.can_manage_health = profile.can_manage_health


async def _ensure_development_livestock_data(session) -> None:
    """Create safe local demo livestock with stable ESP32 identifiers."""
    farms = list(await session.scalars(select(Farm).order_by(Farm.code)))
    if not farms:
        return
    samples = [
        ("CRF-003", "CR-001", "Bella", "COW", "HOLSTEIN", "FEMALE", "ESP32-COW-001"),
        ("CRF-003", "CR-002", "Atlas", "COW", "ANGUS", "MALE", "ESP32-COW-002"),
        ("LSP-002", "LP-001", "Luna", "SHEEP", "MERINO", "FEMALE", "ESP32-SHEEP-001"),
        ("LSP-002", "LP-002", "Milo", "SHEEP", "DORPER", "MALE", "ESP32-SHEEP-002"),
        ("NVF-001", "NV-001", "Nala", "GOAT", "SAANEN", "FEMALE", "ESP32-GOAT-001"),
        ("NVF-001", "NV-002", "Rocco", "GOAT", "BOER", "MALE", "ESP32-GOAT-002"),
    ]
    farm_by_code = {farm.code: farm for farm in farms}
    for farm_code, ear_tag, name, species, breed, sex, device_identifier in samples:
        farm = farm_by_code.get(farm_code)
        if farm is None:
            continue
        animal = await session.scalar(
            select(Animal).where(Animal.farm_id == farm.id, Animal.ear_tag == ear_tag)
        )
        if animal is None:
            animal = Animal(
                farm_id=farm.id,
                ear_tag=ear_tag,
                name=name,
                species=species,
                breed=breed,
                sex=sex,
                weight=420.0 if species == "COW" else 65.0 if species == "SHEEP" else 55.0,
                status="ACTIVE",
            )
            session.add(animal)
            await session.flush()
        device = await session.scalar(
            select(Esp32Device).where(Esp32Device.device_identifier == device_identifier)
        )
        if device is None:
            session.add(
                Esp32Device(
                    farm_id=farm.id,
                    animal_id=animal.id,
                    device_identifier=device_identifier,
                    device_model="FarmPulse Tracker V1",
                    firmware_version="1.0.0",
                    battery_level=86.0,
                    status="ONLINE",
                    is_active=True,
                    last_seen_at=datetime.now(timezone.utc),
                )
            )

    has_alert = await session.scalar(select(Alert.id).limit(1))
    if has_alert is None:
        first_animal = await session.scalar(select(Animal).order_by(Animal.ear_tag).limit(1))
        if first_animal is not None:
            session.add(
                Alert(
                    farm_id=first_animal.farm_id,
                    animal_id=first_animal.id,
                    alert_type="LOW_BATTERY",
                    severity="WARNING",
                    status="ACTIVE",
                    title="Tracker battery needs attention",
                    message="The demonstration tracker battery is below the preferred threshold.",
                    occurred_at=datetime.now(timezone.utc),
                )
            )
