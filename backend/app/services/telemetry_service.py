from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import SpatialRuleViolation
from app.models.business import Alert
from app.models.telemetry import (
    AnimalLocationHistory,
    CurrentAnimalLocation,
    DeviceRouteHistory,
    GatewayReception,
    ProcessedIoTMessage,
    SensorMeasurement,
    ZoneEvent,
)
from app.repositories.telemetry_repository import TelemetryRepository
from app.schemas.telemetry import IoTIngestResult, IoTMessage
from app.services.sync_service import SyncService
from app.websocket.events import (
    ALERT_CREATED,
    ANIMAL_LOCATION_UPDATED,
    DEVICE_NETWORK_ROUTE_CHANGED,
    MEASUREMENT_RECEIVED,
)
from app.websocket.manager import manager

MEASUREMENT_UNITS = {
    "body_temperature": "°C",
    "ambient_temperature": "°C",
    "humidity": "%",
    "activity": "%",
    "heart_rate": "bpm",
    "weight": "kg",
    "battery": "%",
    "rumination": "min",
    "movement": "count",
}


class TelemetryService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repository = TelemetryRepository(session)

    async def ingest(self, data: IoTMessage) -> IoTIngestResult:
        farm = await self.repository.get_farm(data.farm_id)
        if farm is None:
            raise SpatialRuleViolation("The farm in the IoT message does not exist")
        if farm.status == "archived":
            raise SpatialRuleViolation("The farm in the IoT message is archived")
        node = await self.repository.get_lora(data.farm_id, data.lora_node_id)
        device = await self.repository.get_device_by_identifier(data.device_id)
        if node is None or device is None:
            raise SpatialRuleViolation("The IoT message references unknown infrastructure or ESP32")
        if device.farm_id != data.farm_id:
            await self._cross_farm_alert(farm.id, device.animal_id, data)
            raise SpatialRuleViolation("An ESP32 message cannot be processed for another farm")
        animal = None
        if device.animal_id is not None:
            animal = await self.repository.get_animal(device.animal_id)
            if animal is None or animal.farm_id != data.farm_id:
                raise SpatialRuleViolation("The ESP32 animal does not belong to the message farm")

        processed = await self.repository.get_processed(data.message_id, device.id)
        received_at = datetime.now(timezone.utc)
        reception = GatewayReception(
            farm_id=farm.id,
            animal_id=device.animal_id,
            esp32_device_id=device.id,
            lora_gateway_id=node.id,
            message_type=data.message_type,
            message_identifier=data.message_id,
            signal_strength=data.radio.rssi,
            signal_to_noise_ratio=data.radio.snr,
            received_at=received_at,
            measured_at=data.timestamp,
            latitude=None if data.location is None else data.location.latitude,
            longitude=None if data.location is None else data.location.longitude,
            metadata_json={"measurements": data.measurements},
        )
        await self.repository.add(reception)
        duplicate = processed is not None
        if processed is None:
            processed = ProcessedIoTMessage(
                message_id=data.message_id,
                esp32_device_id=device.id,
                first_received_at=received_at,
                selected_reception_id=reception.id,
                processing_status="PROCESSING",
            )
            await self.repository.add(processed)
            await self._update_route(device.id, device.animal_id, farm.id, node.id, data)
            if data.location is not None and animal is not None:
                await self._record_location(animal.id, device.id, node.id, data, received_at)
            if data.measurements:
                await self._record_measurements(
                    device.id, device.animal_id, farm.id, node.id, data, received_at
                )
            processed.processing_status = "PROCESSED"
            processed.processed_at = received_at
        elif await self._is_better_reception(reception, processed):
            processed.selected_reception_id = reception.id

        device.last_seen_at = received_at
        device.status = "ONLINE"
        if data.battery is not None:
            device.battery_level = data.battery
        node.last_seen_at = received_at
        node.status = "online"
        await SyncService(self.session).enqueue(
            "telemetry.message",
            data.model_dump(mode="json"),
            farm_id=farm.id,
        )
        await self.session.commit()

        if not duplicate:
            if data.location is not None and animal is not None:
                await manager.broadcast_farm(
                    farm.id,
                    {
                        "type": ANIMAL_LOCATION_UPDATED,
                        "timestamp": received_at.isoformat(),
                        "data": {
                            "animal_id": str(animal.id),
                            "latitude": data.location.latitude,
                            "longitude": data.location.longitude,
                        },
                    },
                )
            if data.measurements:
                await manager.broadcast_farm(
                    farm.id,
                    {
                        "type": MEASUREMENT_RECEIVED,
                        "timestamp": received_at.isoformat(),
                        "data": {
                            "device_id": device.device_identifier,
                            "message_id": data.message_id,
                        },
                    },
                )
        return IoTIngestResult(
            message_id=data.message_id,
            reception_id=reception.id,
            duplicate_business_message=duplicate,
        )

    async def _update_route(
        self,
        device_id,
        animal_id,
        farm_id,
        node_id,
        data: IoTMessage,
    ) -> None:
        current = await self.repository.get_current_route(device_id)
        now = datetime.now(timezone.utc)
        if (
            current is not None
            and current.lora_gateway_id == node_id
        ):
            current.last_seen_at = now
            current.message_count += 1
            current.average_rssi = self._average(
                current.average_rssi, data.radio.rssi, current.message_count
            )
            current.average_snr = self._average(
                current.average_snr, data.radio.snr, current.message_count
            )
            return
        previous_lora_id = None if current is None else current.lora_gateway_id
        if current is not None:
            current.is_current = False
            current.last_seen_at = now
        route = DeviceRouteHistory(
            farm_id=farm_id,
            animal_id=animal_id,
            esp32_device_id=device_id,
            lora_gateway_id=node_id,
            first_seen_at=now,
            last_seen_at=now,
            average_rssi=data.radio.rssi,
            average_snr=data.radio.snr,
        )
        await self.repository.add(route)
        if current is not None:
            await manager.broadcast_farm(
                farm_id,
                {
                    "type": DEVICE_NETWORK_ROUTE_CHANGED,
                    "timestamp": now.isoformat(),
                    "data": {
                        "animal_id": None if animal_id is None else str(animal_id),
                        "previous_lora_node_id": str(previous_lora_id),
                        "new_lora_node_id": str(node_id),
                        "reason": "normal_roaming",
                    },
                },
            )

    async def _record_measurements(
        self,
        device_id,
        animal_id,
        farm_id,
        node_id,
        data: IoTMessage,
        received_at: datetime,
    ) -> None:
        for measurement_type, value in data.measurements.items():
            numeric_value = value if isinstance(value, (int, float)) else None
            record = SensorMeasurement(
                farm_id=farm_id,
                animal_id=animal_id,
                esp32_device_id=device_id,
                source_lora_gateway_id=node_id,
                message_id=data.message_id,
                measurement_type=measurement_type.upper(),
                numeric_value=numeric_value,
                text_value=None if numeric_value is not None else str(value),
                unit=MEASUREMENT_UNITS.get(measurement_type),
                measured_at=data.timestamp,
                received_at=received_at,
            )
            await self.repository.add(record)

    async def _record_location(
        self, animal_id, device_id, node_id, data: IoTMessage, received_at: datetime
    ) -> None:
        if data.location is None:
            return
        point = self.repository.point(data.location.longitude, data.location.latitude)
        previous = await self.repository.get_current_location(animal_id)
        animal = await self.repository.get_animal(animal_id)
        if animal is None:
            return
        in_farm = await self.repository.farm_covers_point(animal.farm_id, point)
        zone = await self.repository.zone_at_point(animal.farm_id, point) if in_farm else None
        zone_id = None if zone is None else zone.id
        previous_zone_id = None if previous is None else previous.current_zone_id
        if previous is None:
            previous = CurrentAnimalLocation(
                animal_id=animal_id,
                esp32_device_id=device_id,
                source_lora_gateway_id=node_id,
                latitude=data.location.latitude,
                longitude=data.location.longitude,
                position=point,
                accuracy=data.location.accuracy,
                current_zone_id=zone_id,
                measured_at=data.timestamp,
                received_at=received_at,
            )
            await self.repository.add(previous)
        else:
            previous.esp32_device_id = device_id
            previous.source_lora_gateway_id = node_id
            previous.latitude = data.location.latitude
            previous.longitude = data.location.longitude
            previous.position = point
            previous.accuracy = data.location.accuracy
            previous.current_zone_id = zone_id
            previous.measured_at = data.timestamp
            previous.received_at = received_at
        animal.current_zone_id = zone_id
        await self.repository.add(
            AnimalLocationHistory(
                animal_id=animal_id,
                esp32_device_id=device_id,
                source_lora_gateway_id=node_id,
                latitude=data.location.latitude,
                longitude=data.location.longitude,
                position=point,
                accuracy=data.location.accuracy,
                zone_id=zone_id,
                measured_at=data.timestamp,
                received_at=received_at,
            )
        )
        if previous_zone_id != zone_id:
            await self._zone_change_events(
                animal, previous_zone_id, zone, node_id, data, received_at
            )
        if not in_farm:
            alert = await self.repository.add_alert(
                farm_id=animal.farm_id,
                animal_id=animal.id,
                alert_type="FARM_BOUNDARY_EXIT",
                severity="CRITICAL",
                title="Animal outside farm boundary",
                message=f"{animal.ear_tag} reported a position outside its farm boundary.",
                occurred_at=received_at,
            )
            await self._broadcast_alert(alert)

    async def _zone_change_events(
        self,
        animal,
        previous_zone_id,
        zone,
        node_id,
        data: IoTMessage,
        occurred_at: datetime,
    ) -> None:
        if data.location is None:
            return
        if previous_zone_id is not None:
            await self.repository.add(
                ZoneEvent(
                    animal_id=animal.id,
                    zone_id=previous_zone_id,
                    event_type="EXITED",
                    latitude=data.location.latitude,
                    longitude=data.location.longitude,
                    occurred_at=occurred_at,
                    source_lora_gateway_id=node_id,
                )
            )
        if zone is not None:
            event_type = "RESTRICTED_ZONE_ENTERED" if zone.is_restricted else "ENTERED"
            await self.repository.add(
                ZoneEvent(
                    animal_id=animal.id,
                    zone_id=zone.id,
                    event_type=event_type,
                    latitude=data.location.latitude,
                    longitude=data.location.longitude,
                    occurred_at=occurred_at,
                    source_lora_gateway_id=node_id,
                )
            )
            if zone.is_restricted:
                alert = await self.repository.add_alert(
                    farm_id=animal.farm_id,
                    animal_id=animal.id,
                    alert_type="RESTRICTED_ZONE_ENTRY",
                    severity="WARNING",
                    title="Animal entered a restricted zone",
                    message=f"{animal.ear_tag} entered {zone.name}.",
                    occurred_at=occurred_at,
                )
                await self._broadcast_alert(alert)

    async def _cross_farm_alert(self, farm_id, animal_id, data: IoTMessage) -> None:
        alert = await self.repository.add_alert(
            farm_id=farm_id,
            animal_id=animal_id,
            alert_type="CROSS_FARM_MESSAGE",
            severity="CRITICAL",
            title="Cross-farm IoT message rejected",
            message=(
                f"Message {data.message_id} was rejected because its ESP32 belongs to another farm."
            ),
            occurred_at=datetime.now(timezone.utc),
        )
        await self.session.commit()
        await self._broadcast_alert(alert)

    @staticmethod
    def _average(current: float | None, incoming: float | None, count: int) -> float | None:
        if incoming is None:
            return current
        if current is None or count <= 1:
            return incoming
        return ((current * (count - 1)) + incoming) / count

    async def _is_better_reception(
        self, reception: GatewayReception, processed: ProcessedIoTMessage
    ) -> bool:
        selected = await self.repository.get_reception(processed.selected_reception_id)
        if selected is None:
            return True
        incoming_snr = (
            reception.signal_to_noise_ratio
            if reception.signal_to_noise_ratio is not None
            else -999.0
        )
        selected_snr = (
            selected.signal_to_noise_ratio if selected.signal_to_noise_ratio is not None else -999.0
        )
        if incoming_snr != selected_snr:
            return incoming_snr > selected_snr
        incoming_rssi = (
            reception.signal_strength if reception.signal_strength is not None else -999.0
        )
        selected_rssi = selected.signal_strength if selected.signal_strength is not None else -999.0
        return incoming_rssi > selected_rssi

    async def _broadcast_alert(self, alert: Alert) -> None:
        await manager.broadcast_farm(
            alert.farm_id,
            {
                "type": ALERT_CREATED,
                "timestamp": alert.occurred_at.isoformat(),
                "data": {
                    "alert_id": str(alert.id),
                    "type": alert.alert_type,
                    "severity": alert.severity,
                },
            },
        )
