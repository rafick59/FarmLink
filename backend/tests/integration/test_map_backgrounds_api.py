"""The farm map's background image through the API: rights, versions, cache, restore."""

from __future__ import annotations

import io
from collections.abc import Iterator
from pathlib import Path

import pytest
from httpx import AsyncClient
from PIL import Image

from app.core.config import get_settings
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database

SETTING = {
    "points": [
        {"image": [0, 0], "map": [10.18, 36.81]},
        {"image": [300, 0], "map": [10.19, 36.81]},
        {"image": [300, 200], "map": [10.19, 36.80]},
        {"image": [0, 200], "map": [10.18, 36.80]},
    ],
    "opacity": 0.7,
}


@pytest.fixture(autouse=True)
def storage(tmp_path: Path) -> Iterator[Path]:
    settings = get_settings()
    saved = (
        settings.MAP_BACKGROUND_DIR,
        settings.MAP_BACKGROUND_KEEP,
        settings.MAP_BACKGROUND_MAX_MB,
    )
    settings.MAP_BACKGROUND_DIR = str(tmp_path)
    yield tmp_path
    settings.MAP_BACKGROUND_DIR, settings.MAP_BACKGROUND_KEEP, settings.MAP_BACKGROUND_MAX_MB = (
        saved
    )


def picture(colour: str = "green", size: tuple[int, int] = (300, 200)) -> bytes:
    output = io.BytesIO()
    Image.new("RGB", size, colour).save(output, "JPEG")
    return output.getvalue()


async def send(api: AsyncClient, farm, user, content: bytes, name: str = "ferme.jpg"):
    return await api.post(
        f"/farms/{farm}/map/backgrounds",
        files={"file": (name, content, "image/jpeg")},
        headers=auth(user),
    )


async def test_the_owner_sends_and_sets_the_image_every_member_sees_it(
    api: AsyncClient, setting: Setting, make_user: MakeUser, storage: Path
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    farm = setting.home.id
    assert (await api.get(f"/farms/{farm}/map/background", headers=auth(owner))).status_code == 204

    sent = await send(api, farm, owner, picture())
    assert sent.status_code == 201, sent.text
    image = sent.json()
    assert image["is_active"] and image["calibration"] is None
    assert (image["width"], image["height"]) == (300, 200)
    assert image["url"].startswith("/map/bg/") and image["url"].endswith(".webp")
    assert image["created_by_name"] == owner.full_name
    stored = list(storage.rglob("*.webp"))
    assert len(stored) == 1 and str(farm) in stored[0].as_posix()

    placed = await api.put(
        f"/farms/{farm}/map/backgrounds/{image['id']}/calibration",
        json=SETTING,
        headers=auth(owner),
    )
    assert placed.status_code == 200, placed.text
    assert placed.json()["calibration"]["opacity"] == 0.7

    for role in ("FARM_MANAGER", "FARM_WORKER", "VETERINARIAN", "READ_ONLY"):
        member = await make_user(role, setting.home)
        shown = await api.get(f"/farms/{farm}/map/background", headers=auth(member))
        assert shown.status_code == 200 and shown.json()["id"] == image["id"]
        webp = await api.get(image["url"], headers=auth(member))
        assert webp.status_code == 200 and webp.headers["content-type"] == "image/webp"
        assert webp.headers["cache-control"] == "public, max-age=31536000, immutable"
        refused = await send(api, farm, member, picture("red"))
        assert refused.status_code == 403, role
        again = await api.put(
            f"/farms/{farm}/map/backgrounds/{image['id']}/calibration",
            json=SETTING,
            headers=auth(member),
        )
        assert again.status_code == 403


async def test_another_farm_sees_nothing(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    stranger = await make_user("FARM_OWNER", setting.other)
    image = (await send(api, setting.home.id, owner, picture())).json()
    assert (
        await api.get(f"/farms/{setting.home.id}/map/background", headers=auth(stranger))
    ).status_code == 403
    assert (await api.get(image["url"], headers=auth(stranger))).status_code == 404
    assert (await api.get(image["url"])).status_code == 401
    assert (await send(api, setting.home.id, stranger, picture())).status_code == 403


async def test_the_phone_gets_304_while_nothing_changed(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    url = f"/farms/{setting.home.id}/map/background"
    image = (await send(api, setting.home.id, owner, picture())).json()
    first = await api.get(url, headers=auth(owner))
    etag = first.headers["etag"]
    same = await api.get(url, headers={**auth(owner), "If-None-Match": etag})
    assert same.status_code == 304 and same.content == b""
    await api.put(
        f"/farms/{setting.home.id}/map/backgrounds/{image['id']}/calibration",
        json=SETTING,
        headers=auth(owner),
    )
    changed = await api.get(url, headers={**auth(owner), "If-None-Match": etag})
    assert changed.status_code == 200 and changed.headers["etag"] != etag


async def test_five_versions_are_kept_each_with_its_setting_and_can_be_restored(
    api: AsyncClient, setting: Setting, make_user: MakeUser, storage: Path
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    farm = setting.home.id
    colours = ["red", "green", "blue", "yellow", "white", "black"]
    sent = []
    for colour in colours:
        image = (await send(api, farm, owner, picture(colour))).json()
        sent.append(image)
    first_kept = sent[1]
    await api.put(
        f"/farms/{farm}/map/backgrounds/{first_kept['id']}/calibration",
        json=SETTING,
        headers=auth(owner),
    )
    versions = (await api.get(f"/farms/{farm}/map/backgrounds", headers=auth(owner))).json()
    assert [item["id"] for item in versions] == [item["id"] for item in reversed(sent[1:])]
    assert [item["is_active"] for item in versions] == [True, False, False, False, False]
    assert len(list(storage.rglob("*.webp"))) == 5  # the oldest file went with its version

    restored = await api.post(
        f"/farms/{farm}/map/backgrounds/{first_kept['id']}/restore", headers=auth(owner)
    )
    assert restored.status_code == 200 and restored.json()["is_active"]
    active = (await api.get(f"/farms/{farm}/map/background", headers=auth(owner))).json()
    assert active["id"] == first_kept["id"] and active["calibration"]["opacity"] == 0.7
    gone = await api.post(
        f"/farms/{farm}/map/backgrounds/{sent[0]['id']}/restore", headers=auth(owner)
    )
    assert gone.status_code == 404


async def test_bad_files_and_bad_settings_are_refused(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    farm = setting.home.id
    fake = await send(api, farm, owner, b"<html>not an image</html>", "ferme.jpg")
    assert fake.status_code == 415 and "JPEG, PNG, WebP and TIFF" in fake.json()["detail"]
    get_settings().MAP_BACKGROUND_MAX_MB = 0
    too_big = await send(api, farm, owner, picture())
    assert too_big.status_code == 413 and "0 MB at most" in too_big.json()["detail"]
    get_settings().MAP_BACKGROUND_MAX_MB = 25

    image = (await send(api, farm, owner, picture())).json()
    url = f"/farms/{farm}/map/backgrounds/{image['id']}/calibration"
    outside = {
        **SETTING,
        "points": [{"image": [900, 0], "map": [10.18, 36.81]}, *SETTING["points"][1:]],
    }
    assert (await api.put(url, json=outside, headers=auth(owner))).status_code == 422
    crossed = {**SETTING, "points": [SETTING["points"][i] for i in (0, 2, 1, 3)]}
    refused = await api.put(url, json=crossed, headers=auth(owner))
    assert refused.status_code == 422 and "Unusable setting" in refused.json()["detail"]
    three = {**SETTING, "points": SETTING["points"][:3]}
    assert (await api.put(url, json=three, headers=auth(owner))).status_code == 422
