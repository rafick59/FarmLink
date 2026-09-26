"""Generated PDFs: each one is rendered, numbered, saved as a document and readable."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path

import pypdfium2
import pytest
from httpx import AsyncClient

from app.core.config import get_settings
from app.core.time import farm_today
from app.pdf.renderer import PdfUnavailable, render_pdf
from tests.integration.conftest import MakeUser, Setting, auth, requires_database


def _engine_available() -> bool:
    try:
        render_pdf("withdrawals.html", _SMOKE)
    except PdfUnavailable:
        return False
    return True


_SMOKE = {
    "farm": {"name": "Test", "city": None},
    "author": {"full_name": "Test"},
    "number": "FP-0000-000000",
    "title": "Test",
    "generated_at": datetime.now(timezone.utc),
    "day": farm_today(),
    "items": [],
}

pytestmark = [
    requires_database,
    pytest.mark.skipif(not _engine_available(), reason="WeasyPrint's Pango is not installed"),
]


@pytest.fixture(autouse=True)
def media_folder(tmp_path: Path) -> Iterator[Path]:
    settings = get_settings()
    previous = settings.MEDIA_ROOT
    settings.MEDIA_ROOT = str(tmp_path)
    yield tmp_path
    settings.MEDIA_ROOT = previous


def pdf_text(content: bytes) -> str:
    document = pypdfium2.PdfDocument(content)
    try:
        return "\n".join(page.get_textpage().get_text_range() for page in document)
    finally:
        document.close()


async def test_every_pdf_is_generated_numbered_and_saved(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    headers = auth(vet)
    animal_id, farm_id = str(setting.animal.id), str(setting.home.id)
    today = farm_today().isoformat()
    base = f"/animals/{animal_id}"

    diagnosis = await api.post(
        f"{base}/diagnoses", json={"diagnosis": "MASTITIS", "severity": "MODERATE"}, headers=headers
    )
    treatment = await api.post(
        f"{base}/treatments",
        json={
            "diagnosis_id": diagnosis.json()["id"],
            "product": "Mastijet Forte",
            "route": "INTRAMAMMARY",
            "dose": "1 injecteur",
            "start_date": today,
            "end_date": today,
            "milk_withdrawal_days": 3,
            "meat_withdrawal_days": 7,
        },
        headers=headers,
    )
    await api.post(
        f"{base}/vaccinations",
        json={"administered_on": today, "vaccine": "Bovilis BVD"},
        headers=headers,
    )
    visit = await api.post(
        f"/farms/{farm_id}/vet-visits",
        json={
            "planned_for": datetime.now(timezone.utc).isoformat(),
            "reason": "Contrôle mammites",
            "animal_ids": [animal_id],
        },
        headers=headers,
    )

    generated = {
        "fiche": (f"{base}/pdf/record", {}, "Fiche animal"),
        "carnet": (f"{base}/pdf/health-book", {}, "Carnet sanitaire"),
        "ordonnance": (
            f"{base}/treatments/{treatment.json()['id']}/pdf/prescription",
            {},
            "Mastijet Forte",
        ),
        "lait": (f"/farms/{farm_id}/pdf/withdrawals", {}, "écarter"),
        "rapport": (
            f"/farms/{farm_id}/pdf/monthly-report",
            {"month": today[:7]},
            "Rapport sanitaire mensuel",
        ),
        "visite": (
            f"/farms/{farm_id}/vet-visits/{visit.json()['id']}/pdf/report",
            {},
            "Contrôle mammites",
        ),
    }
    numbers = set()
    for name, (url, params, expected) in generated.items():
        response = await api.post(url, params=params, headers=headers)
        assert response.status_code == 201, (name, response.text)
        document = response.json()
        assert (document["source"], document["mime_type"]) == ("GENERATED", "application/pdf")
        content = (await api.get(f"/documents/{document['id']}/file", headers=headers)).content
        text = pdf_text(content)
        # The number printed on the PDF is the document's own number.
        assert document["number"] in text, name
        assert expected in text, name
        numbers.add(document["number"])
    assert len(numbers) == len(generated)

    prescriptions = await api.get(
        f"{base}/documents", params={"doc_type": "PRESCRIPTION"}, headers=headers
    )
    assert prescriptions.json()[0]["treatment_id"] == treatment.json()["id"]


async def test_generation_rules(api: AsyncClient, setting: Setting, make_user: MakeUser) -> None:
    breeder = await make_user("FARM_MANAGER", setting.home)
    reader = await make_user("READ_ONLY", setting.home)
    outsider = await make_user("VETERINARIAN", setting.other)
    animal_id, farm_id = str(setting.animal.id), str(setting.home.id)
    today = farm_today().isoformat()

    noted = await api.post(
        f"/animals/{animal_id}/treatments",
        json={
            "product": "Produit noté",
            "route": "ORAL",
            "dose": "10 ml",
            "start_date": today,
            "end_date": today,
            "milk_withdrawal_days": 0,
            "meat_withdrawal_days": 0,
        },
        headers=auth(breeder),
    )
    # An unverified note is not a prescription.
    unverified = await api.post(
        f"/animals/{animal_id}/treatments/{noted.json()['id']}/pdf/prescription",
        headers=auth(breeder),
    )
    assert unverified.status_code == 422

    record = f"/animals/{animal_id}/pdf/record"
    assert (await api.post(record, headers=auth(breeder))).status_code == 201
    assert (await api.post(record, headers=auth(reader))).status_code == 403
    assert (await api.post(record, headers=auth(outsider))).status_code == 403
    bad_month = await api.post(
        f"/farms/{farm_id}/pdf/monthly-report", params={"month": "2026-13"}, headers=auth(breeder)
    )
    assert bad_month.status_code == 422
