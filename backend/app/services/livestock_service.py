from __future__ import annotations

from dataclasses import dataclass
from dataclasses import field as dataclass_field
from datetime import date, datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

import app.models  # noqa: F401  (every table must be known to measure a record)
from app.core.exceptions import Conflict, PermissionDenied, ResourceNotFound, SpatialRuleViolation
from app.core.permissions import (
    FARM_OWNER,
    FarmPermissionSnapshot,
    can_manage_animals,
    can_manage_health,
    can_manage_infrastructure,
    can_record_animal_data,
    is_system_administrator,
)
from app.core.time import farm_today
from app.database.base import Base
from app.models.animal import Animal, AnimalOrigin, Esp32Device, Movement, MovementType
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
    AnimalEsp32Registration,
    AnimalFamily,
    AnimalRead,
    AnimalUpdate,
    BirthCreate,
    Esp32Assignment,
    Esp32Create,
    Esp32Read,
    Esp32Update,
    FamilyMember,
    GatewayReceptionRead,
    LocationRead,
    MovementCreate,
    ParentInput,
    RouteRead,
    SensorMeasurementRead,
)
from app.services.audit import changes_between, record_action, snapshot
from app.services.sync_service import SyncService

# Not part of an animal's record: its collar (detached) and its weights (counted apart).
RECORD_FREE_TABLES = {"esp32_devices", "animal_weights"}

# An animal that left the herd; a new ENTRY movement brings it back.
LEFT_HERD_STATUSES = {"SOLD", "DECEASED"}
STATUS_AFTER_EXIT = {
    MovementType.SALE.value: "SOLD",
    MovementType.CULL.value: "SOLD",  # réforme: leaves for slaughter
    MovementType.DEATH.value: "DECEASED",
}

# Upper bound on ancestors recorded in a single request (a pedigree of ~7 full generations).
MAX_NEW_ANCESTORS = 250


@dataclass
class _Lineage:
    """Context shared while resolving an animal's parents, recursively."""

    farm_id: UUID
    species: str
    user_id: UUID
    # Animals that may not become ancestors (the animal itself and its descendants).
    forbidden: set[UUID] = dataclass_field(default_factory=set)
    # New ancestors, in creation order: parents always come before their children.
    created: list[Animal] = dataclass_field(default_factory=list)
    count: int = 0


class LivestockService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = LivestockRepository(session)
        self.permissions = FarmPermissionRepository(session)

    async def list_animals(
        self, user: User, farm_id: UUID | None = None, include_ancestors: bool = False
    ) -> list[AnimalRead]:
        farm_ids = await self._accessible_farm_ids(user)
        if farm_id is not None:
            await self._farm_permission(farm_id, user)
        return [
            self._animal_read(animal)
            for animal in await self.repository.list_animals(farm_ids, farm_id, include_ancestors)
        ]

    async def get_family(self, animal_id: UUID, user: User) -> AnimalFamily:
        animal = await self._animal_or_not_found(animal_id)
        await self._farm_permission(animal.farm_id, user)
        related = (
            await self.repository.ancestor_ids(animal.id)
            | await self.repository.descendant_ids(animal.id)
            | await self.repository.sibling_ids(animal)
        )
        members = [animal, *await self.repository.animals_by_ids(related - {animal.id})]
        return AnimalFamily(
            animal_id=animal.id,
            members=[
                FamilyMember(
                    id=member.id,
                    ear_tag=member.ear_tag,
                    name=member.name,
                    species=member.species,
                    breed=member.breed,
                    sex=member.sex,
                    birth_date=member.birth_date,
                    status=member.status,
                    origin=member.origin,
                    mother_id=member.mother_id,
                    father_id=member.father_id,
                )
                for member in members
                if member.farm_id == animal.farm_id
            ],
        )

    async def get_animal(self, animal_id: UUID, user: User) -> AnimalRead:
        animal = await self._animal_or_not_found(animal_id)
        await self._farm_permission(animal.farm_id, user)
        return self._animal_read(animal)

    async def create_animal(self, data: AnimalCreate, user: User) -> AnimalRead:
        permission = await self._farm_permission(data.farm_id, user)
        if not can_manage_animals(user, permission):
            raise PermissionDenied("You cannot create animals for this farm")
        lineage = _Lineage(farm_id=data.farm_id, species=data.species, user_id=user.id)
        animal = Animal(
            **data.model_dump(exclude={"esp32", "mother", "father"}),
            origin=AnimalOrigin.ACQUIRED.value,
            created_by=user.id,
        )
        animal.entry_date = data.entry_date or farm_today()
        return await self._register(animal, data.mother, data.father, lineage, data.esp32, user)

    async def create_birth(self, data: BirthCreate, user: User) -> AnimalRead:
        mother = await self._animal_or_not_found(data.mother_id)
        permission = await self._farm_permission(mother.farm_id, user)
        if not can_manage_animals(user, permission):
            raise PermissionDenied("You cannot record births for this farm")
        if mother.origin == AnimalOrigin.ANCESTOR.value:
            raise SpatialRuleViolation("The mother of a birth on the farm must be a farm animal")
        lineage = _Lineage(farm_id=mother.farm_id, species=mother.species, user_id=user.id)
        animal = Animal(
            **data.model_dump(exclude={"esp32", "mother_id", "father"}),
            farm_id=mother.farm_id,
            species=mother.species,
            status="ACTIVE",
            origin=AnimalOrigin.BORN_ON_FARM.value,
            entry_date=data.birth_date,
            created_by=user.id,
        )
        return await self._register(
            animal, ParentInput(existing_id=mother.id), data.father, lineage, data.esp32, user
        )

    async def _register(
        self,
        animal: Animal,
        mother: ParentInput | None,
        father: ParentInput | None,
        lineage: _Lineage,
        esp32: AnimalEsp32Registration | None,
        user: User,
    ) -> AnimalRead:
        try:
            animal.mother_id = await self._resolve_parent(
                "mother", mother, animal.birth_date, lineage
            )
            animal.father_id = await self._resolve_parent(
                "father", father, animal.birth_date, lineage
            )
            await self.repository.add(animal)
            device = None
            if esp32 is not None:
                device = await self.repository.add(
                    Esp32Device(
                        farm_id=animal.farm_id,
                        animal_id=animal.id,
                        status="OFFLINE",
                        is_active=True,
                        **esp32.model_dump(),
                    )
                )
            # Parents are queued before their children so a cloud replica can link them.
            for ancestor in lineage.created:
                await self._enqueue_animal(ancestor, None)
            await self._enqueue_animal(animal, device)
            if animal.weight is not None:
                await self.repository.add(
                    AnimalWeight(
                        animal_id=animal.id,
                        weight_kg=animal.weight,
                        measured_at=datetime.now(timezone.utc),
                        recorded_by=user.id,
                    )
                )
            await self.session.commit()
        except SpatialRuleViolation:
            await self.session.rollback()
            raise
        except IntegrityError as error:
            await self.session.rollback()
            raise SpatialRuleViolation(
                "The ear tag, work number or collar identifier is already in use, or the "
                "animal already has an active collar."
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
        changes = data.model_dump(exclude_unset=True, exclude={"mother", "father"})
        before = snapshot(animal, [*changes, "mother_id", "father_id"])
        try:
            await self._check_own_changes(animal, changes)
            for field, value in changes.items():
                setattr(animal, field, value)
            if {"mother", "father"} & data.model_fields_set:
                # The animal itself and all its descendants can never become its ancestors.
                lineage = _Lineage(
                    farm_id=animal.farm_id,
                    species=animal.species,
                    user_id=user.id,
                    forbidden={animal.id} | await self.repository.descendant_ids(animal.id),
                )
                if "mother" in data.model_fields_set:
                    animal.mother_id = await self._resolve_parent(
                        "mother", data.mother, animal.birth_date, lineage
                    )
                if "father" in data.model_fields_set:
                    animal.father_id = await self._resolve_parent(
                        "father", data.father, animal.birth_date, lineage
                    )
                for ancestor in lineage.created:
                    await self._enqueue_animal(ancestor, None)
            await self._check_parents_born_before(animal)
            if (
                animal.entry_date is not None
                and animal.birth_date is not None
                and animal.entry_date < animal.birth_date
            ):
                raise SpatialRuleViolation("An animal cannot enter the farm before it is born")
            await self._enqueue_animal(animal, None)
            audit = changes_between(before, snapshot(animal, [*changes, "mother_id", "father_id"]))
            if audit:
                await record_action(
                    self.session,
                    actor=user,
                    farm_id=animal.farm_id,
                    action="animal.updated",
                    resource_type="animal",
                    resource_id=animal.id,
                    changes=audit,
                    details={"animal": animal.name or animal.ear_tag},
                )
            await self.session.commit()
        except SpatialRuleViolation:
            await self.session.rollback()
            raise
        except IntegrityError as error:
            await self.session.rollback()
            raise SpatialRuleViolation(
                "An animal already uses this ear tag or work number in the farm"
            ) from error
        updated = await self._animal_or_not_found(animal.id)
        return self._animal_read(updated)

    async def _check_own_changes(self, animal: Animal, changes: dict) -> None:
        """Keep the animal consistent with the family it already has."""
        if "species" in changes and changes["species"] != animal.species:
            if (
                animal.mother_id is not None
                or animal.father_id is not None
                or await self.repository.descendant_ids(animal.id)
            ):
                raise SpatialRuleViolation(
                    "The species cannot change for an animal that has recorded relatives"
                )
        if changes.get("sex") == "MALE" and await self.repository.has_children_as(
            animal.id, "mother"
        ):
            raise SpatialRuleViolation("This animal is recorded as a mother and must stay female")
        if changes.get("sex") == "FEMALE" and await self.repository.has_children_as(
            animal.id, "father"
        ):
            raise SpatialRuleViolation("This animal is recorded as a father and must stay male")
        new_birth = changes.get("birth_date")
        if new_birth is not None:
            first_child = await self.repository.earliest_child_birth_date(animal.id)
            if first_child is not None and new_birth >= first_child:
                raise SpatialRuleViolation("An animal must be born before its offspring")

    async def _check_parents_born_before(self, animal: Animal) -> None:
        for parent_id in (animal.mother_id, animal.father_id):
            if parent_id is None or animal.birth_date is None:
                continue
            parent = await self._animal_or_not_found(parent_id)
            if parent.birth_date is not None and parent.birth_date >= animal.birth_date:
                raise SpatialRuleViolation("An animal must be born after its parents")

    async def _resolve_parent(
        self, role: str, parent: ParentInput | None, child_birth: date | None, lineage: _Lineage
    ) -> UUID | None:
        """Validate an existing parent, or record a new ancestor and, recursively, its parents."""
        if parent is None:
            return None
        expected_sex = "FEMALE" if role == "mother" else "MALE"
        if parent.existing_id is not None:
            existing = await self.repository.get_animal(parent.existing_id)
            if existing is None:
                raise ResourceNotFound("Parent animal not found")
            if existing.id in lineage.forbidden:
                raise SpatialRuleViolation(
                    "An animal cannot be its own ancestor: this parent is the animal itself "
                    "or one of its descendants"
                )
            if existing.farm_id != lineage.farm_id:
                raise SpatialRuleViolation("Animal parents must belong to the same farm")
            if existing.species != lineage.species:
                raise SpatialRuleViolation("Parents must be of the same species as the animal")
            if existing.sex != expected_sex:
                raise SpatialRuleViolation(
                    "The mother must be a female"
                    if role == "mother"
                    else "The father must be a male"
                )
            self._check_born_before(existing.birth_date, child_birth)
            return existing.id

        new = parent.new
        assert new is not None  # guaranteed by ParentInput
        lineage.count += 1
        if lineage.count > MAX_NEW_ANCESTORS:
            raise SpatialRuleViolation(
                f"At most {MAX_NEW_ANCESTORS} ancestors can be added at once"
            )
        self._check_born_before(new.birth_date, child_birth)
        ancestor = Animal(
            farm_id=lineage.farm_id,
            species=lineage.species,
            sex=expected_sex,
            ear_tag=new.ear_tag or f"ANC-{uuid4().hex[:8].upper()}",
            name=new.name,
            breed=new.breed,
            birth_date=new.birth_date,
            status="ACTIVE",
            origin=AnimalOrigin.ANCESTOR.value,
            created_by=lineage.user_id,
        )
        ancestor.mother_id = await self._resolve_parent(
            "mother", new.mother, new.birth_date, lineage
        )
        ancestor.father_id = await self._resolve_parent(
            "father", new.father, new.birth_date, lineage
        )
        await self.repository.add(ancestor)
        lineage.created.append(ancestor)
        return ancestor.id

    @staticmethod
    def _check_born_before(parent_birth: date | None, child_birth: date | None) -> None:
        if parent_birth is not None and child_birth is not None and parent_birth >= child_birth:
            raise SpatialRuleViolation("A parent must be born before its offspring")

    async def _enqueue_animal(self, animal: Animal, device: Esp32Device | None) -> None:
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
                    "weight": animal.weight,
                    "photo_url": animal.photo_url,
                    "status": animal.status,
                    "origin": animal.origin,
                    "work_number": animal.work_number,
                    "father_ref": animal.father_ref,
                    "entry_date": (
                        None if animal.entry_date is None else animal.entry_date.isoformat()
                    ),
                    "mother_id": None if animal.mother_id is None else str(animal.mother_id),
                    "father_id": None if animal.father_id is None else str(animal.father_id),
                },
                "esp32": None
                if device is None
                else {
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
        permission = await self._farm_permission(device.farm_id, user)
        if not can_manage_infrastructure(user, permission):
            raise PermissionDenied("You cannot modify collars for this farm")
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(device, field, value)
        await self.session.commit()
        return self._device_read(device)

    async def assign_device(self, device_id: UUID, data: Esp32Assignment, user: User) -> Esp32Read:
        device = await self._device_or_not_found(device_id)
        permission = await self._farm_permission(device.farm_id, user)
        if not can_manage_infrastructure(user, permission):
            raise PermissionDenied("You cannot assign collars for this farm")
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
        permission = await self._farm_permission(device.farm_id, user)
        if not can_manage_infrastructure(user, permission):
            raise PermissionDenied("You cannot unassign collars for this farm")
        device.animal_id = None
        await self.session.commit()
        return self._device_read(device)

    async def delete_animal(self, animal_id: UUID, user: User) -> None:
        """Correct a data-entry mistake: only an animal whose record is still empty.

        An animal that really lived on the farm leaves it through a movement (sale,
        culling, death) and keeps its record.
        """
        animal, _ = await self._animal_permission(animal_id, user)
        if not is_system_administrator(user):
            membership = await self.permissions.get_assignment(user.id, animal.farm_id)
            if membership is None or membership.role_name != FARM_OWNER:
                raise PermissionDenied("Only the farm owner can delete an animal")
        if await self._record_size(animal.id):
            raise Conflict(
                "This animal already has a record (care, documents, movements, offspring…): "
                "record its exit from the herd instead"
            )
        # Its collar becomes free again; the starting weight goes with the animal.
        await self.session.execute(
            update(Esp32Device)
            .where(Esp32Device.animal_id == animal.id)
            .values(animal_id=None, is_active=False)
        )
        await self.session.execute(delete(AnimalWeight).where(AnimalWeight.animal_id == animal.id))
        farm_id = animal.farm_id
        await record_action(
            self.session,
            actor=user,
            farm_id=farm_id,
            action="animal.deleted",
            resource_type="animal",
            resource_id=animal.id,
            details={"animal": animal.name or animal.ear_tag, "ear_tag": animal.ear_tag},
        )
        # Plain SQL delete: the ORM cascade would also delete the collar just freed.
        self.session.expunge(animal)
        await self.session.execute(delete(Animal).where(Animal.id == animal_id))
        await SyncService(self.session).enqueue(
            "animal.deleted", {"id": str(animal_id)}, farm_id=farm_id
        )
        await self.session.commit()

    async def _record_size(self, animal_id: UUID) -> int:
        """Rows about this animal, beyond its collar and its starting weight."""
        total = 0
        for table in Base.metadata.sorted_tables:
            for foreign_key in table.foreign_keys:
                target = foreign_key.column
                if target.table.name != "animals" or target.name != "id":
                    continue
                if table.name in RECORD_FREE_TABLES:
                    continue
                total += (
                    await self.session.scalar(
                        select(func.count())
                        .select_from(table)
                        .where(foreign_key.parent == animal_id)
                    )
                    or 0
                )
        weights = await self.session.scalar(
            select(func.count())
            .select_from(AnimalWeight)
            .where(AnimalWeight.animal_id == animal_id)
        )
        return total + max(0, (weights or 0) - 1)

    async def list_movements(self, animal_id: UUID, user: User) -> list[Movement]:
        animal, _ = await self._animal_permission(animal_id, user)
        return await self.repository.list_movements(animal.id)

    async def add_movement(self, animal_id: UUID, data: MovementCreate, user: User) -> Movement:
        animal, permission = await self._animal_permission(animal_id, user)
        if not can_manage_animals(user, permission):
            raise PermissionDenied("You cannot record movements for this farm")
        if animal.origin == AnimalOrigin.ANCESTOR.value:
            raise SpatialRuleViolation("An ancestor never lived on the farm")
        if animal.birth_date is not None and data.occurred_on < animal.birth_date:
            raise SpatialRuleViolation("A movement cannot happen before the animal is born")
        has_left = animal.status in LEFT_HERD_STATUSES
        if data.movement_type == MovementType.ENTRY.value:
            if not has_left:
                raise SpatialRuleViolation("This animal is already in the herd")
            animal.status = "ACTIVE"
            animal.entry_date = data.occurred_on
        else:
            if has_left:
                raise SpatialRuleViolation("This animal has already left the herd")
            animal.status = STATUS_AFTER_EXIT[data.movement_type]

        movement = Movement(
            farm_id=animal.farm_id,
            animal_id=animal.id,
            recorded_by=user.id,
            **data.model_dump(),
        )
        self.session.add(movement)
        await self._enqueue_animal(animal, None)
        await self.session.commit()
        return movement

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
        # Every role except read-only may acknowledge an alert (veterinarians included).
        if not can_record_animal_data(user, permission):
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
            weight=animal.weight,
            photo_url=animal.photo_url,
            status=animal.status,
            origin=animal.origin,
            work_number=animal.work_number,
            father_ref=animal.father_ref,
            entry_date=animal.entry_date,
            mother_id=animal.mother_id,
            father_id=animal.father_id,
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
