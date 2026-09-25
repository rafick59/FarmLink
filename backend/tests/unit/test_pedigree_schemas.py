from __future__ import annotations

from typing import Any
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.livestock import AncestorCreate, AnimalCreate, BirthCreate, ParentInput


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


def test_breed_and_sex_are_required_for_a_new_animal() -> None:
    for field in ("breed", "sex"):
        payload = animal_payload()
        del payload[field]
        with pytest.raises(ValidationError):
            AnimalCreate.model_validate(payload)


def test_parents_can_be_given_as_many_generations_back_as_known() -> None:
    animal = AnimalCreate.model_validate(
        animal_payload(
            mother={
                "new": {
                    "name": "Rosa",
                    "mother": {
                        "new": {"name": "Grand-mère", "father": {"new": {"ear_tag": "X-1"}}}
                    },
                }
            },
            father={"existing_id": str(uuid4())},
        )
    )

    assert animal.mother is not None and animal.mother.new is not None
    grandmother = animal.mother.new.mother
    assert grandmother is not None and grandmother.new is not None
    assert grandmother.new.father is not None and grandmother.new.father.new is not None
    assert grandmother.new.father.new.ear_tag == "X-1"


def test_a_parent_is_either_existing_or_new() -> None:
    with pytest.raises(ValidationError):
        ParentInput()
    with pytest.raises(ValidationError):
        ParentInput(existing_id=uuid4(), new=AncestorCreate(name="Rosa"))


def test_an_ancestor_needs_a_name_or_an_ear_tag() -> None:
    with pytest.raises(ValidationError, match="name or an ear tag"):
        AncestorCreate(name="  ", breed="HOLSTEIN")


def test_a_newborn_can_be_registered_without_a_collar() -> None:
    birth = BirthCreate.model_validate(
        {
            "mother_id": str(uuid4()),
            "ear_tag": "CALF-1",
            "sex": "MALE",
            "breed": "CROISEE",
            "birth_date": "2026-09-01",
        }
    )

    assert birth.esp32 is None and birth.weight is None
