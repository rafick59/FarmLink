"""Documents: upload with real type checks, previews, access rules, soft delete, scans."""

from __future__ import annotations

import io
import re
from collections.abc import Iterator
from pathlib import Path

import pypdfium2
import pytest
from httpx import AsyncClient
from PIL import Image

from app.core.config import get_settings
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


@pytest.fixture(autouse=True)
def media_folder(tmp_path: Path) -> Iterator[Path]:
    """Store files in a temporary folder, never in the real media folder."""
    settings = get_settings()
    previous = (settings.MEDIA_ROOT, settings.MAX_UPLOAD_MB)
    settings.MEDIA_ROOT, settings.MAX_UPLOAD_MB = str(tmp_path), 1
    yield tmp_path
    settings.MEDIA_ROOT, settings.MAX_UPLOAD_MB = previous


def image_bytes(fmt: str, size: tuple[int, int] = (640, 480), color: str = "green") -> bytes:
    output = io.BytesIO()
    Image.new("RGB", size, color).save(output, fmt)
    return output.getvalue()


def pdf_bytes(pages: int = 2) -> bytes:
    output = io.BytesIO()
    images = [Image.new("RGB", (595, 842), "white") for _ in range(pages)]
    images[0].save(output, "PDF", save_all=True, append_images=images[1:])
    return output.getvalue()


def form(**extra: str) -> dict[str, str]:
    return {"doc_type": "PRESCRIPTION", "title": "Ordonnance mammite", **extra}


async def upload(api, animal_id, headers, content, name="doc.pdf", mime="application/pdf", **extra):
    return await api.post(
        f"/animals/{animal_id}/documents",
        data=form(**extra),
        files={"file": (name, content, mime)},
        headers=headers,
    )


async def test_pdf_upload_is_numbered_previewed_and_served(
    api: AsyncClient, setting: Setting, make_user: MakeUser, media_folder: Path
) -> None:
    worker = await make_user("FARM_WORKER", setting.home)
    headers, animal_id = auth(worker), str(setting.animal.id)
    content = pdf_bytes(2)

    created = await upload(api, animal_id, headers, content, tags="mammite, Quartier AG")

    assert created.status_code == 201, created.text
    document = created.json()
    assert re.fullmatch(r"FP-\d{4}-000001", document["number"])
    assert (document["mime_type"], document["page_count"], document["source"]) == (
        "application/pdf",
        2,
        "UPLOAD",
    )
    assert document["tags"] == ["mammite", "quartier ag"]
    stored = list(media_folder.rglob("*.pdf"))
    assert len(stored) == 1 and str(setting.home.id) in stored[0].as_posix()

    file = await api.get(f"/documents/{document['id']}/file", headers=headers)
    assert file.status_code == 200 and file.content == content
    assert file.headers["content-type"] == "application/pdf"
    assert file.headers["content-disposition"].startswith("inline")
    download = await api.get(
        f"/documents/{document['id']}/file", params={"download": 1}, headers=headers
    )
    assert download.headers["content-disposition"].startswith("attachment")
    assert f"{document['number']}.pdf" in download.headers["content-disposition"]

    preview = await api.get(f"/documents/{document['id']}/thumbnail", headers=headers)
    assert preview.status_code == 200 and preview.headers["content-type"] == "image/jpeg"
    assert max(Image.open(io.BytesIO(preview.content)).size) <= 320

    second = await upload(api, animal_id, headers, image_bytes("PNG"), "photo.png", "image/png")
    assert second.json()["number"].endswith("000002")
    assert second.json()["mime_type"] == "image/png" and second.json()["thumbnail_url"]


async def test_only_real_pdf_jpeg_png_within_the_size_limit_are_accepted(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    headers, animal_id = auth(owner), str(setting.animal.id)

    fake_pdf = b"MZ\x90\x00" + b"\x00" * 200  # a Windows program renamed .pdf
    assert (await upload(api, animal_id, headers, fake_pdf)).status_code == 415
    text_as_png = b"hello, not an image"
    assert (
        await upload(api, animal_id, headers, text_as_png, "x.png", "image/png")
    ).status_code == 415
    broken_png = image_bytes("PNG")[:60]
    assert (
        await upload(api, animal_id, headers, broken_png, "x.png", "image/png")
    ).status_code == 415
    gif = image_bytes("GIF")
    assert (await upload(api, animal_id, headers, gif, "x.gif", "image/gif")).status_code == 415
    assert (await upload(api, animal_id, headers, b"")).status_code == 415
    too_big = b"%PDF-1.7\n" + b"0" * (1024 * 1024)  # limit set to 1 MB for the tests
    assert (await upload(api, animal_id, headers, too_big)).status_code == 413
    bad_type = await api.post(
        f"/animals/{animal_id}/documents",
        data={"doc_type": "SECRET", "title": "X"},
        files={"file": ("doc.pdf", pdf_bytes(1), "application/pdf")},
        headers=headers,
    )
    assert bad_type.status_code == 422


async def test_access_follows_farm_membership(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    reader = await make_user("READ_ONLY", setting.home)
    outsider = await make_user("VETERINARIAN", setting.other)
    animal_id, farm_id = str(setting.animal.id), str(setting.home.id)
    document = (await upload(api, animal_id, auth(owner), pdf_bytes(1))).json()

    # Read-only members see the files but cannot add any.
    assert (await upload(api, animal_id, auth(reader), pdf_bytes(1))).status_code == 403
    assert (
        await api.get(f"/documents/{document['id']}/file", headers=auth(reader))
    ).status_code == 200
    # Another farm's veterinarian sees nothing, not even with the exact address.
    for url in (
        f"/documents/{document['id']}",
        f"/documents/{document['id']}/file",
        f"/documents/{document['id']}/thumbnail",
        f"/animals/{animal_id}/documents",
        f"/farms/{farm_id}/documents",
    ):
        assert (await api.get(url, headers=auth(outsider))).status_code == 403, url
    assert (await upload(api, animal_id, auth(outsider), pdf_bytes(1))).status_code == 403
    # Not signed in.
    assert (await api.get(f"/documents/{document['id']}/file")).status_code == 401


async def test_lists_filter_and_authors_or_owner_manage_documents(
    api: AsyncClient, setting: Setting, make_user: MakeUser, media_folder: Path
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    author = await make_user("FARM_WORKER", setting.home)
    colleague = await make_user("FARM_WORKER", setting.home)
    animal_id, farm_id = str(setting.animal.id), str(setting.home.id)
    prescription = (await upload(api, animal_id, auth(author), pdf_bytes(1))).json()
    photo = (
        await upload(
            api,
            animal_id,
            auth(author),
            image_bytes("JPEG"),
            "boiterie.jpg",
            "image/jpeg",
            doc_type="PHOTO",
            title="Sabot postérieur droit",
            tags="boiterie",
        )
    ).json()

    only_photos = await api.get(
        f"/animals/{animal_id}/documents", params={"doc_type": "PHOTO"}, headers=auth(owner)
    )
    assert [item["id"] for item in only_photos.json()] == [photo["id"]]
    by_tag = await api.get(
        f"/farms/{farm_id}/documents", params={"q": "boiter"}, headers=auth(owner)
    )
    assert [item["id"] for item in by_tag.json()] == [photo["id"]]

    meta = {"doc_type": "LAB_RESULT", "title": "Analyse de lait", "tags": ["lait"]}
    assert (
        await api.patch(f"/documents/{prescription['id']}", json=meta, headers=auth(colleague))
    ).status_code == 403
    edited = await api.patch(f"/documents/{prescription['id']}", json=meta, headers=auth(author))
    assert edited.status_code == 200 and edited.json()["doc_type"] == "LAB_RESULT"

    assert (
        await api.delete(f"/documents/{photo['id']}", headers=auth(colleague))
    ).status_code == 403
    assert (await api.delete(f"/documents/{photo['id']}", headers=auth(owner))).status_code == 204
    assert (await api.get(f"/documents/{photo['id']}", headers=auth(owner))).status_code == 404
    remaining = (await api.get(f"/animals/{animal_id}/documents", headers=auth(owner))).json()
    assert [item["id"] for item in remaining] == [prescription["id"]]
    # Deleting only hides the document: the file stays on disk.
    assert len(list(media_folder.rglob("*.jpg"))) >= 1


async def test_links_must_concern_the_same_animal(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    vet = await make_user("VETERINARIAN", setting.home)
    headers, animal_id = auth(vet), str(setting.animal.id)
    diagnosis = await api.post(
        f"/animals/{animal_id}/diagnoses",
        json={"diagnosis": "MASTITIS", "severity": "MILD"},
        headers=headers,
    )
    linked = await upload(
        api, animal_id, headers, pdf_bytes(1), diagnosis_id=diagnosis.json()["id"]
    )
    assert linked.status_code == 201 and linked.json()["diagnosis_id"] == diagnosis.json()["id"]

    animals = (await api.get("/animals", headers=headers)).json()
    other = next(
        item["id"]
        for item in animals
        if item["farm_id"] == str(setting.home.id) and item["id"] != animal_id
    )
    wrong = await upload(api, other, headers, pdf_bytes(1), diagnosis_id=diagnosis.json()["id"])
    assert wrong.status_code == 422


async def test_phone_photos_become_one_pdf(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    worker = await make_user("FARM_WORKER", setting.home)
    headers, animal_id = auth(worker), str(setting.animal.id)
    url = f"/animals/{animal_id}/documents/scan"
    photos = [
        ("photos", (f"page{index}.jpg", image_bytes("JPEG", (3000, 4000), color), "image/jpeg"))
        for index, color in enumerate(("white", "gray", "white"))
    ]

    scanned = await api.post(
        url, data=form(title="Ordonnance scannée"), files=photos, headers=headers
    )

    assert scanned.status_code == 201, scanned.text
    body = scanned.json()
    assert (body["source"], body["mime_type"], body["page_count"]) == ("SCAN", "application/pdf", 3)
    pdf = (await api.get(f"/documents/{body['id']}/file", headers=headers)).content
    document = pypdfium2.PdfDocument(pdf)
    try:
        assert len(document) == 3
    finally:
        document.close()

    not_a_photo = [("photos", ("page.pdf", pdf_bytes(1), "application/pdf"))]
    assert (await api.post(url, data=form(), files=not_a_photo, headers=headers)).status_code == 415
    assert (await api.post(url, data=form(), headers=headers)).status_code == 422
