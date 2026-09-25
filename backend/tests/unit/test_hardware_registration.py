from __future__ import annotations

from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.farm import FarmInitialLoRaGatewayCreate
from app.schemas.livestock import AnimalCreate, Esp32Create
from app.schemas.telemetry import IoTMessage


def test_gateway_registration_keeps_physical_identity_and_normalizes_it() -> None:
    gateway = FarmInitialLoRaGatewayCreate(
        name="North gateway",
        hardware_id="  A1B2C3D4E5F60708  ",
        network_address="north-gateway",
        frequency_band="EU868",
        firmware_version="1.4.2",
        latitude=36.8,
        longitude=10.2,
    )

    assert gateway.hardware_id == "a1b2c3d4e5f60708"
    assert gateway.communication_protocol == "MQTT"


def test_animal_cannot_be_registered_without_its_esp32() -> None:
    with pytest.raises(ValidationError):
        AnimalCreate.model_validate(
            {
                "farm_id": str(uuid4()),
                "ear_tag": "COW-001",
                "species": "COW",
                "birth_date": "2024-03-12",
                "weight": 320,
            }
        )


def test_iot_identifiers_are_normalized_to_registered_device_format() -> None:
    message = IoTMessage.model_validate(
        {
            "message_id": "msg-1",
            "farm_id": str(uuid4()),
            "lora_node_id": " A1B2C3D4E5F60708 ",
            "device_id": " esp32-cow-001 ",
            "timestamp": "2026-08-04T10:00:00Z",
        }
    )

    assert message.lora_node_id == "a1b2c3d4e5f60708"
    assert message.device_id == "ESP32-COW-001"


def test_existing_animal_device_repair_requires_complete_hardware_details() -> None:
    with pytest.raises(ValidationError):
        Esp32Create.model_validate(
            {
                "farm_id": str(uuid4()),
                "animal_id": str(uuid4()),
                "device_identifier": "ESP32-COW-002",
            }
        )
