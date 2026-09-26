from __future__ import annotations

import asyncio
import json
import logging
from datetime import date, datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import UUID

from geoalchemy2.functions import ST_GeomFromGeoJSON, ST_SetSRID
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.database.session import async_session
from app.models.animal import Animal, Esp32Device
from app.models.farm import Farm
from app.models.infrastructure import LoRaGateway
from app.models.sync import CloudSyncEvent, SyncOutbox
from app.models.zone import FarmZone
from app.repositories.sync_repository import SyncRepository
from app.schemas.sync import (
    SyncEventBatch,
    SyncEventEnvelope,
    SyncReceiveResult,
    SyncStatusRead,
)

logger = logging.getLogger(__name__)


def _geometry(value: dict):
    return ST_SetSRID(ST_GeomFromGeoJSON(json.dumps(value)), 4326)


class SyncService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = SyncRepository(session)
        self.settings = get_settings()

    async def enqueue(
        self,
        event_type: str,
        payload: dict,
        *,
        farm_id: UUID | None,
    ) -> None:
        if self.settings.DEPLOYMENT_ROLE != "farm":
            return
        self.repository.add(
            SyncOutbox(
                site_id=self.settings.FARM_SITE_ID,
                farm_id=farm_id,
                event_type=event_type,
                payload=payload,
            )
        )
        await self.session.flush()

    async def status(self) -> SyncStatusRead:
        pending, failed, last_synced = await self.repository.status()
        return SyncStatusRead(
            deployment_role=self.settings.DEPLOYMENT_ROLE,
            site_id=self.settings.FARM_SITE_ID,
            cloud_configured=bool(
                self.settings.CLOUD_SYNC_API_URL and self.settings.CLOUD_SYNC_TOKEN
            ),
            pending_events=pending,
            failed_attempts=failed,
            last_synced_at=last_synced,
        )

    async def receive(self, batch: SyncEventBatch) -> SyncReceiveResult:
        accepted = 0
        duplicates = 0
        for envelope in batch.events:
            if await self.repository.cloud_event_exists(envelope.id):
                duplicates += 1
                continue
            self.repository.add(
                CloudSyncEvent(
                    id=envelope.id,
                    site_id=envelope.site_id,
                    farm_id=envelope.farm_id,
                    event_type=envelope.event_type,
                    payload=envelope.payload,
                    occurred_at=envelope.occurred_at,
                )
            )
            await self._project(envelope)
            accepted += 1
        await self.session.commit()
        return SyncReceiveResult(accepted=accepted, duplicates=duplicates)

    async def _project(self, event: SyncEventEnvelope) -> None:
        if event.event_type == "farm.snapshot":
            await self._project_farm(event.payload)
        elif event.event_type == "animal.snapshot":
            await self._project_animal(event.payload)
        elif event.event_type == "animal.deleted":
            animal = await self.session.get(Animal, UUID(event.payload["id"]))
            if animal is not None:
                await self.session.delete(animal)
        elif event.event_type == "gateway.snapshot":
            await self._project_gateway(event.payload)
        elif event.event_type == "esp32.snapshot":
            await self._project_esp32(event.payload)
        elif event.event_type == "telemetry.message":
            from app.schemas.telemetry import IoTMessage
            from app.services.telemetry_service import TelemetryService

            await TelemetryService(self.session).ingest(
                IoTMessage.model_validate(event.payload)
            )

    async def _project_farm(self, payload: dict) -> None:
        farm_data = payload["farm"]
        farm_id = UUID(farm_data["id"])
        farm = await self.session.get(Farm, farm_id)
        if farm is None:
            farm = Farm(id=farm_id, name=farm_data["name"], code=farm_data["code"])
            self.session.add(farm)
        for field in (
            "name",
            "code",
            "address",
            "city",
            "region",
            "country",
            "postal_code",
            "latitude",
            "longitude",
            "area_hectares",
            "status",
        ):
            setattr(farm, field, farm_data.get(field))
        farm.boundary = _geometry(farm_data["boundary"])
        await self.session.flush()

        for zone_data in payload.get("zones", []):
            zone_id = UUID(zone_data["id"])
            zone = await self.session.get(FarmZone, zone_id)
            if zone is None:
                zone = FarmZone(id=zone_id, farm_id=farm_id, name=zone_data["name"])
                self.session.add(zone)
            for field in (
                "name",
                "code",
                "zone_type",
                "is_restricted",
                "entry_alert_enabled",
                "exit_alert_enabled",
                "description",
            ):
                setattr(zone, field, zone_data.get(field))
            zone.boundary = _geometry(zone_data["boundary"])

        for gateway_data in payload.get("gateways", []):
            gateway_id = UUID(gateway_data["id"])
            gateway = await self.session.get(LoRaGateway, gateway_id)
            if gateway is None:
                gateway = LoRaGateway(
                    id=gateway_id,
                    farm_id=farm_id,
                    name=gateway_data["name"],
                    hardware_id=gateway_data["hardware_id"],
                )
                self.session.add(gateway)
            for field in (
                "name",
                "hardware_id",
                "network_address",
                "ip_address",
                "frequency_band",
                "communication_protocol",
                "firmware_version",
                "latitude",
                "longitude",
                "status",
            ):
                setattr(gateway, field, gateway_data.get(field))

    async def _project_animal(self, payload: dict) -> None:
        animal_data = payload["animal"]
        animal_id = UUID(animal_data["id"])
        farm_id = UUID(animal_data["farm_id"])
        animal = await self.session.get(Animal, animal_id)
        if animal is None:
            animal = Animal(
                id=animal_id,
                farm_id=farm_id,
                ear_tag=animal_data["ear_tag"],
                species=animal_data["species"],
            )
            self.session.add(animal)
        for field in (
            "ear_tag",
            "name",
            "species",
            "breed",
            "sex",
            "weight",
            "photo_url",
            "status",
            "work_number",
            "father_ref",
        ):
            setattr(animal, field, animal_data.get(field))
        animal.entry_date = (
            date.fromisoformat(animal_data["entry_date"]) if animal_data.get("entry_date") else None
        )
        animal.birth_date = (
            date.fromisoformat(animal_data["birth_date"])
            if animal_data.get("birth_date")
            else None
        )
        animal.origin = animal_data.get("origin") or "ACQUIRED"
        for parent_field in ("mother_id", "father_id"):
            parent_id = animal_data.get(parent_field)
            setattr(animal, parent_field, UUID(parent_id) if parent_id else None)
        animal.created_by = None
        await self.session.flush()

        # Ancestors and newborns may have no collar.
        device_data = payload.get("esp32")
        if device_data is None:
            return
        device_id = UUID(device_data["id"])
        device = await self.session.get(Esp32Device, device_id)
        if device is None:
            device = Esp32Device(
                id=device_id,
                farm_id=farm_id,
                animal_id=animal_id,
                device_identifier=device_data["device_identifier"],
            )
            self.session.add(device)
        for field in (
            "device_identifier",
            "serial_number",
            "mac_address",
            "device_model",
            "firmware_version",
            "battery_level",
            "status",
            "is_active",
        ):
            setattr(device, field, device_data.get(field))

    async def _project_gateway(self, payload: dict) -> None:
        gateway_id = UUID(payload["id"])
        farm_id = UUID(payload["farm_id"])
        gateway = await self.session.get(LoRaGateway, gateway_id)
        if gateway is None:
            gateway = LoRaGateway(
                id=gateway_id,
                farm_id=farm_id,
                name=payload["name"],
                hardware_id=payload["hardware_id"],
            )
            self.session.add(gateway)
        for field in (
            "name",
            "hardware_id",
            "network_address",
            "ip_address",
            "frequency_band",
            "communication_protocol",
            "firmware_version",
            "latitude",
            "longitude",
            "coverage_radius_meters",
            "status",
            "is_active",
        ):
            setattr(gateway, field, payload.get(field))

    async def _project_esp32(self, payload: dict) -> None:
        device_id = UUID(payload["id"])
        device = await self.session.get(Esp32Device, device_id)
        if device is None:
            device = Esp32Device(
                id=device_id,
                farm_id=UUID(payload["farm_id"]),
                animal_id=UUID(payload["animal_id"]),
                device_identifier=payload["device_identifier"],
            )
            self.session.add(device)
        for field in (
            "device_identifier",
            "serial_number",
            "mac_address",
            "device_model",
            "firmware_version",
            "battery_level",
            "status",
            "is_active",
        ):
            setattr(device, field, payload.get(field))


class CloudSyncWorker:
    def __init__(self) -> None:
        self.settings = get_settings()
        self._task: asyncio.Task[None] | None = None
        self._stop = asyncio.Event()

    async def start(self) -> None:
        if (
            self.settings.DEPLOYMENT_ROLE != "farm"
            or not self.settings.CLOUD_SYNC_API_URL
            or not self.settings.CLOUD_SYNC_TOKEN
        ):
            return
        self._task = asyncio.create_task(self._run())

    async def stop(self) -> None:
        self._stop.set()
        if self._task is not None:
            await self._task
            self._task = None

    async def _run(self) -> None:
        while not self._stop.is_set():
            try:
                await self._push_once()
            except Exception as error:
                logger.warning("Cloud synchronization deferred: %s", error)
            try:
                await asyncio.wait_for(
                    self._stop.wait(),
                    timeout=self.settings.CLOUD_SYNC_INTERVAL_SECONDS,
                )
            except TimeoutError:
                pass

    async def _push_once(self) -> None:
        async with async_session() as session:
            repository = SyncRepository(session)
            rows = await repository.pending(self.settings.CLOUD_SYNC_BATCH_SIZE)
            if not rows:
                return
            payload = {
                "events": [
                    {
                        "id": str(row.id),
                        "site_id": row.site_id,
                        "farm_id": None if row.farm_id is None else str(row.farm_id),
                        "event_type": row.event_type,
                        "payload": row.payload,
                        "occurred_at": row.occurred_at.isoformat(),
                    }
                    for row in rows
                ]
            }
            try:
                await asyncio.to_thread(self._post, payload)
            except Exception as error:
                for row in rows:
                    row.attempts += 1
                    row.last_error = str(error)[:1000]
                await session.commit()
                raise
            synced_at = datetime.now(timezone.utc)
            for row in rows:
                row.synced_at = synced_at
                row.last_error = None
            await session.commit()

    def _post(self, payload: dict) -> None:
        request = Request(
            self.settings.CLOUD_SYNC_API_URL or "",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "X-FarmPulse-Sync-Token": self.settings.CLOUD_SYNC_TOKEN or "",
            },
            method="POST",
        )
        try:
            with urlopen(request, timeout=20) as response:  # noqa: S310 - configured hub URL
                if response.status not in {200, 201}:
                    raise RuntimeError(f"Cloud hub returned HTTP {response.status}")
        except (HTTPError, URLError, TimeoutError) as error:
            raise RuntimeError("Cloud hub is currently unreachable") from error


cloud_sync_worker = CloudSyncWorker()
