from __future__ import annotations

from datetime import date, timedelta
from typing import Any
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.livestock import AnimalCreate, AnimalRead, AnimalUpdate


def animal_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "farm_id": str(uuid4()),
        "ear_tag": "COW-001",
        "species": "COW",
        "breed": "HOLSTEIN",
        "sex": "FEMALE",
        "birth_date": "2024-03-12",
        "weight": 320,
        "esp32": {
            "device_identifier": "esp32-cow-001",
            "serial_number": "SN-001",
            "device_model": "FarmLink collar",
            "firmware_version": "1.0.0",
        },
    }
    payload.update(overrides)
    return payload


def test_animal_is_registered_with_its_birth_date() -> None:
    animal = AnimalCreate.model_validate(animal_payload())

    assert animal.birth_date == date(2024, 3, 12)


def test_birth_date_is_required_to_register_an_animal() -> None:
    payload = animal_payload()
    del payload["birth_date"]

    with pytest.raises(ValidationError):
        AnimalCreate.model_validate(payload)


def test_birth_date_cannot_be_in_the_future() -> None:
    tomorrow = date.today() + timedelta(days=2)

    with pytest.raises(ValidationError, match="future"):
        AnimalCreate.model_validate(animal_payload(birth_date=tomorrow.isoformat()))
    with pytest.raises(ValidationError, match="future"):
        AnimalUpdate.model_validate({"birth_date": tomorrow.isoformat()})


def test_birth_date_cannot_be_implausibly_old() -> None:
    with pytest.raises(ValidationError, match="40 years"):
        AnimalCreate.model_validate(animal_payload(birth_date="1950-01-01"))


def test_intake_age_is_no_longer_part_of_the_animal_api() -> None:
    assert "age_months" not in AnimalCreate.model_fields
    assert "age_months" not in AnimalUpdate.model_fields
    assert "age_months" not in AnimalRead.model_fields
