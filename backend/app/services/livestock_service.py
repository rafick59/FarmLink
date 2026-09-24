from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.core.permissions import (
    FarmPermissionSnapshot,
    can_manage_animals,
    can_manage_health,
    can_record_animal_data,
    is_system_administrator,
)
from app.models.animal import Animal, Esp32Device
from app.models.business import Alert, AnimalWeight, HealthRecord, MilkProduction, ReproductionEvent
from app.models.telemetry import (
    AnimalLocationHistory,
    CurrentAnimalLocation,
    DeviceRouteHistory,
    GatewayReception,
    SensorMeasurement,
)
from app.models.user import User
from app.repositories.farm_permission_repository import FarmPermissionRepository
from app.repositories.livestock_repository import LivestockRepository
from app.schemas.business import (
    HealthRecordCreate,
    MilkProductionCreate,
    ReproductionEventCreate,
    WeightCreate,
)
from app.schemas.livestock import (
    AnimalCreate,
    AnimalRead,
    AnimalUpdate,
    Esp32Assignment,
    Esp32Create,
    Esp32Read,
    Esp32Update,
    GatewayReceptionRead,
    LocationRead,
    RouteRead,
    SensorMeasurementRead,
)
from app.services.sync_service import SyncService


class LivestockService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = LivestockRepository(session)
        self.permissions = FarmPermissionRepository(session)

    async def list_animals(self, user: User, farm_id: UUID | None = None) -> list[AnimalRead]:
        farm_ids = await self._accessible_farm_ids(user)
        if farm_id is not None:
            await self._farm_permission(farm_id, user)
        return [
            self._animal_read(animal)
            for animal in await self.repository.list_animals(farm_ids, farm_id)
        ]

    async def get_animal(self, animal_id: UUID, user: User) -> AnimalRead:
        animal = await self._animal_or_not_found(animal_id)
        await self._farm_permission(animal.farm_id, user)
        return self._animal_read(animal)

    async def create_animal(self, data: AnimalCreate, user: User) -> AnimalRead:
        permission = await self._farm_permission(data.farm_id, user)
        if not can_manage_animals(user, permission):
            raise PermissionDenied("You cannot create animals for this farm")
        for parent_id in (data.mother_id, data.father_id):
            if parent_id is not None:
                parent = await self._animal_or_not_found(parent_id)
                if parent.farm_id != data.farm_id:
                    raise SpatialRuleViolation("Animal parents must belong to the same farm")
        animal_data = data.model_dump(exclude={"esp32"})
        animal = Animal(**animal_data, created_by=user.id)
        try:
            await self.repository.add(animal)
            device = await self.repository.add(
                Esp32Device(
                    farm_id=animal.farm_id,
                    animal_id=animal.id,
                    status="OFFLINE",
                    is_active=True,
                    **data.esp32.model_dump(),
                )
            )
            await SyncService(self.session).enqueue(
                "animal.snapshot",
                {
                    "animal": {
                        "id": str(animal.id),
                        "farm_id": str(animal.farm_id),
                        "ear_tag": animal.ear_tag,
                        "name": animal.name,
                        "species": animal.species,
                        "breed": animal.breed,
                        "sex": animal.sex,
                        "birth_date": (
                            None if animal.birth_date is None else animal.birth_date.isoformat()
                        ),
                        "age_months": animal.age_months,
                        "weight": animal.weight,
                        "photo_url": animal.photo_url,
                        "status": animal.status,
                    },
                    "esp32": {
                        "id": str(device.id),
                        "device_identifier": device.device_identifier,
                        "serial_number": device.serial_number,
                        "mac_address": device.mac_address,
                        "device_model": device.device_model,
                        "firmware_version": device.firmware_version,
                        "battery_level": device.battery_level,
                        "status": device.status,
                        "is_active": device.is_active,
                    },
                },
                farm_id=animal.farm_id,
            )
            await self.repository.add(
                AnimalWeight(
                    animal_id=animal.id,
                    weight_kg=data.weight,
                    measured_at=datetime.now(timezone.utc),
                    recorded_by=user.id,
                )
            )
            await self.session.commit()
        except IntegrityError as error:
            await self.session.rollback()
            raise SpatialRuleViolation(
                "The ear tag or ESP32 device identifier is already in use, or the "
                "animal already has an active ESP32."
            ) from error
        # The newly created model does not have its relationship collection loaded.
        # Reload it with the repository's select-in options before building the API view.
        created = await self._animal_or_not_found(animal.id)
        return self._animal_read(created)

    async def update_animal(self, animal_id: UUID, data: AnimalUpdate, user: User) -> AnimalRead:
        animal = await self._animal_or_not_found(animal_id)
        permission = await self._farm_permission(animal.farm_id, user)
        if not can_manage_animals(user, permission):
            raise PermissionDenied("You cannot modify animals for this farm")
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(animal, field, value)
        try:
            await self.session.commit()
        except IntegrityError as error:
            await self.session.rollback()
            raise SpatialRuleViolation("An animal already uses this ear tag in the farm") from error
        updated = await self._animal_or_not_found(animal.id)
        return self._animal_read(updated)

    async def list_devices(self, user: User) -> list[Esp32Read]:
        farm_ids = await self._accessible_farm_ids(user)
        return [
            self._device_read(device) for device in await self.repository.list_devices(farm_ids)
        ]

    async def get_device(self, device_id: UUID, user: User) -> Esp32Read:
        device = await self._device_or_not_found(device_id)
        await self._farm_permission(device.farm_id, user)
        return self._device_read(device)

    async def create_device(self, data: Esp32Create, user: User) -> Esp32Read:
        permission = await self._farm_permission(data.farm_id, user)
        if not can_manage_animals(user, permission):
            raise PermissionDenied("You cannot register ESP32 devices for this farm")
        animal = await self._animal_or_not_found(data.animal_id)
        if animal.farm_id != data.farm_id:
            raise SpatialRuleViolation("The ESP32 and animal must belong to the same farm")
        device = Esp32Device(**data.model_dump())
        try:
            await self.repository.add(device)
            await SyncService(self.session).enqueue(
                "esp32.snapshot",
                {
                    "id": str(device.id),
                    "farm_id": str(device.farm_id),
                    "animal_id": str(device.animal_id),
                    "device_identifier": device.device_identifier,
                    "serial_number": device.serial_number,
                    "mac_address": device.mac_address,
                    "device_model": device.device_model,
                    "firmware_version": device.firmware_version,
                    "battery_level": device.battery_level,
                    "status": device.status,
                    "is_active": device.is_active,
                },
                farm_id=device.farm_id,
            )
            await self.session.commit()
        except IntegrityError as error:
            await self.session.rollback()
            raise SpatialRuleViolation(
                "The ESP32 identifier or active animal assignment is already in use"
            ) from error
        return self._device_read(device)

    async def update_device(self, device_id: UUID, data: Esp32Update, user: User) -> Esp32Read:
        device = await self._device_or_not_found(device_id)
        await self._farm_permission(device.farm_id, user)
        if not is_system_administrator(user):
            raise PermissionDenied("Only system administrators can modify ESP32 devices")
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(device, field, value)
        await self.session.commit()
        return self._device_read(device)

    async def assign_device(self, device_id: UUID, data: Esp32Assignment, user: User) -> Esp32Read:
        device = await self._device_or_not_found(device_id)
        await self._farm_permission(device.farm_id, user)
        if not is_system_administrator(user):
            raise PermissionDenied("Only system administrators can assign ESP32 devices")
        animal = await self._animal_or_not_found(data.animal_id)
        if animal.farm_id != device.farm_id:
            raise SpatialRuleViolation("The ESP32 and animal must belong to the same farm")
        device.animal_id = animal.id
        device.is_active = True
        try:
            await self.session.commit()
        except IntegrityError as error:
            await self.session.rollback()
            raise SpatialRuleViolation("An animal may have only one active ESP32 device") from error
        return self._device_read(device)

    async def unassign_device(self, device_id: UUID, user: User) -> Esp32Read:
        device = await self._device_or_not_found(device_id)
        await self._farm_permission(device.farm_id, user)
        if not is_system_administrator(user):
            raise PermissionDenied("Only system administrators can unassign ESP32 devices")
        device.animal_id = None
        await self.session.commit()
        return self._device_read(device)

    async def current_location(self, animal_id: UUID, user: User) -> LocationRead | None:
        animal = await self._animal_or_not_found(animal_id)
        await self._farm_permission(animal.farm_id, user)
        location = await self.repository.current_location(animal_id)
        return None if location is None else self._location_read(location)

    async def location_history(self, animal_id: UUID, user: User) -> list[LocationRead]:
        animal = await self._animal_or_not_found(animal_id)
        await self._farm_permission(animal.farm_id, user)
        return [
            self._location_read(location)
            for location in await self.repository.location_history(animal_id)
        ]

    async def route_history(self, device_id: UUID, user: User) -> list[RouteRead]:
        device = await self._device_or_not_found(device_id)
        await self._farm_permission(device.farm_id, user)
        return [self._route_read(route) for route in await self.repository.route_history(device_id)]

    async def measurements(self, animal_id: UUID, user: User) -> list[SensorMeasurementRead]:
        animal = await self._animal_or_not_found(animal_id)
        await self._farm_permission(animal.farm_id, user)
        active_device = next((device for device in animal.esp32_devices if device.is_active), None)
        if active_device is None:
            return []
        return [
            self._measurement_read(measurement)
            for measurement in await self.repository.measurements(active_device.id)
        ]

    async def receptions(self, device_id: UUID, user: User) -> list[GatewayReceptionRead]:
        if not is_system_administrator(user):
            raise PermissionDenied("Only system administrators can view technical packet logs")
        device = await self._device_or_not_found(device_id)
        return [
            self._reception_read(reception)
            for reception in await self.repository.receptions(device.id)
        ]

    async def add_weight(self, data: WeightCreate, user: User) -> AnimalWeight:
        animal, permission = await self._animal_permission(data.animal_id, user)
        if not can_record_animal_data(user, permission):
            raise PermissionDenied("You cannot record animal data for this farm")
        record = AnimalWeight(**data.model_dump(), recorded_by=user.id)
        animal.weight = data.weight_kg
        await self.repository.add(record)
        await self.session.commit()
        return record

    async def add_health_record(self, data: HealthRecordCreate, user: User) -> HealthRecord:
        _, permission = await self._animal_permission(data.animal_id, user)
        if not can_manage_health(user, permission):
            raise PermissionDenied("You cannot record animal health information for this farm")
        record = HealthRecord(**data.model_dump(), recorded_by=user.id)
        await self.repository.add(record)
        await self.session.commit()
        return record

    async def add_reproduction_event(
        self, data: ReproductionEventCreate, user: User
    ) -> ReproductionEvent:
        _, permission = await self._animal_permission(data.animal_id, user)
        if not can_manage_health(user, permission):
            raise PermissionDenied("You cannot record reproduction information for this farm")
        record = ReproductionEvent(**data.model_dump(), recorded_by=user.id)
        await self.repository.add(record)
        await self.session.commit()
        return record

    async def add_milk_production(self, data: MilkProductionCreate, user: User) -> MilkProduction:
        _, permission = await self._animal_permission(data.animal_id, user)
        if not can_record_animal_data(user, permission):
            raise PermissionDenied("You cannot record milk production for this farm")
        record = MilkProduction(**data.model_dump(), recorded_by=user.id)
        await self.repository.add(record)
        await self.session.commit()
        return record

    async def list_alerts(self, user: User) -> list[Alert]:
        return await self.repository.list_alerts(await self._accessible_farm_ids(user))

    async def update_alert(self, alert_id: UUID, status: str, user: User) -> Alert:
        alert = await self.repository.get_alert(alert_id)
        if alert is None:
            raise ResourceNotFound("Alert not found")
        permission = await self._farm_permission(alert.farm_id, user)
        if not can_manage_animals(user, permission):
            raise PermissionDenied("You cannot update alerts for this farm")
        alert.status = status
        if status in {"RESOLVED", "DISMISSED"}:
            alert.resolved_at = datetime.now(timezone.utc)
            alert.resolved_by = user.id
        await self.session.commit()
        return alert

    async def _accessible_farm_ids(self, user: User) -> set[UUID] | None:
        if is_system_administrator(user):
            return None
        return await self.permissions.list_viewable_farm_ids(user.id)

    async def _farm_permission(self, farm_id: UUID, user: User) -> FarmPermissionSnapshot | None:
        if await self.repository.get_farm(farm_id) is None:
            raise ResourceNotFound("Farm not found")
        if is_system_administrator(user):
            return None
        permission = await self.permissions.get_user_farm_permission(user.id, farm_id)
        if permission is None or not permission.can_view:
            raise PermissionDenied("You are not assigned to this farm")
        return permission

    async def _animal_or_not_found(self, animal_id: UUID) -> Animal:
        animal = await self.repository.get_animal(animal_id)
        if animal is None:
            raise ResourceNotFound("Animal not found")
        return animal

    async def _device_or_not_found(self, device_id: UUID) -> Esp32Device:
        device = await self.repository.get_device(device_id)
        if device is None:
            raise ResourceNotFound("ESP32 device not found")
        return device

    async def _animal_permission(
        self, animal_id: UUID, user: User
    ) -> tuple[Animal, FarmPermissionSnapshot | None]:
        animal = await self._animal_or_not_found(animal_id)
        return animal, await self._farm_permission(animal.farm_id, user)

    @staticmethod
    def _device_read(device: Esp32Device) -> Esp32Read:
        return Esp32Read(
            id=device.id,
            farm_id=device.farm_id,
            animal_id=device.animal_id,
            device_identifier=device.device_identifier,
            serial_number=device.serial_number,
            mac_address=device.mac_address,
            device_model=device.device_model,
            firmware_version=device.firmware_version,
            battery_level=device.battery_level,
            status=device.status,
            is_active=device.is_active,
            last_seen_at=device.last_seen_at,
            installed_at=device.installed_at,
        )

    @classmethod
    def _animal_read(cls, animal: Animal) -> AnimalRead:
        active_device = next((device for device in animal.esp32_devices if device.is_active), None)
        return AnimalRead(
            id=animal.id,
            farm_id=animal.farm_id,
            ear_tag=animal.ear_tag,
            name=animal.name,
            species=animal.species,
            breed=animal.breed,
            sex=animal.sex,
            birth_date=animal.birth_date,
            age_months=animal.age_months,
            weight=animal.weight,
            photo_url=animal.photo_url,
            status=animal.status,
            current_zone_id=animal.current_zone_id,
            created_by_id=animal.created_by,
            esp32_device=None if active_device is None else cls._device_read(active_device),
        )

    @staticmethod
    def _location_read(
        location: CurrentAnimalLocation | AnimalLocationHistory,
    ) -> LocationRead:
        return LocationRead(
            animal_id=location.animal_id,
            latitude=location.latitude,
            longitude=location.longitude,
            accuracy=location.accuracy,
            # History rows are immutable observations; only the current-position
            # projection retains the zone determined at ingestion time.
            current_zone_id=getattr(
                location, "current_zone_id", getattr(location, "zone_id", None)
            ),
            measured_at=location.measured_at,
            received_at=location.received_at,
        )

    @staticmethod
    def _route_read(route: DeviceRouteHistory) -> RouteRead:
        return RouteRead(
            id=route.id,
            animal_id=route.animal_id,
            esp32_device_id=route.esp32_device_id,
            lora_gateway_id=route.lora_gateway_id,
            first_seen_at=route.first_seen_at,
            last_seen_at=route.last_seen_at,
            message_count=route.message_count,
            average_rssi=route.average_rssi,
            average_snr=route.average_snr,
            is_current=route.is_current,
        )

    @staticmethod
    def _measurement_read(measurement: SensorMeasurement) -> SensorMeasurementRead:
        return SensorMeasurementRead(
            id=measurement.id,
            animal_id=measurement.animal_id,
            esp32_device_id=measurement.esp32_device_id,
            measurement_type=measurement.measurement_type,
            numeric_value=measurement.numeric_value,
            text_value=measurement.text_value,
            unit=measurement.unit,
            measured_at=measurement.measured_at,
            received_at=measurement.received_at,
        )

    @staticmethod
    def _reception_read(reception: GatewayReception) -> GatewayReceptionRead:
        return GatewayReceptionRead(
            id=reception.id,
            animal_id=reception.animal_id,
            esp32_device_id=reception.esp32_device_id,
            lora_gateway_id=reception.lora_gateway_id,
            message_type=reception.message_type,
            message_identifier=reception.message_identifier,
            signal_strength=reception.signal_strength,
            signal_to_noise_ratio=reception.signal_to_noise_ratio,
            received_at=reception.received_at,
            measured_at=reception.measured_at,
        )
