"""Profile photos: checked, cropped square, cleaned and re-encoded in WebP."""

from __future__ import annotations

import io
from pathlib import Path
from uuid import uuid4

import pytest
from PIL import Image

from app.core import avatar_image
from app.core.config import get_settings


def photo(size: tuple[int, int], kind: str = "JPEG", **options: object) -> bytes:
    output = io.BytesIO()
    Image.new("RGB", size, "green").save(output, kind, **options)
    return output.getvalue()


def test_a_phone_photo_becomes_a_clean_square_webp() -> None:
    exif = Image.Exif()
    exif[0x0110] = "Phone 12"  # camera model
    exif[0x0112] = 6  # rotated: the sent picture is 400 × 300, shown as 300 × 400
    encoded = avatar_image.process(photo((400, 300), exif=exif.tobytes()))

    with Image.open(io.BytesIO(encoded)) as image:
        side = get_settings().AVATAR_SIDE
        assert image.format == "WEBP"
        assert image.size == (side, side)
        assert not image.getexif()
        assert "exif" not in image.info and "xmp" not in image.info


@pytest.mark.parametrize("kind", ["PNG", "WEBP"])
def test_png_and_webp_are_accepted(kind: str) -> None:
    assert avatar_image.process(photo((50, 80), kind)).startswith(b"RIFF")


@pytest.mark.parametrize(
    "content",
    [b"%PDF-1.7 not a picture", b"GIF89a....", b"\xff\xd8\xff damaged jpeg"],
)
def test_other_or_damaged_files_are_refused(content: bytes) -> None:
    with pytest.raises(avatar_image.InvalidAvatar):
        avatar_image.process(content)


def test_too_many_pixels_is_refused_before_decoding(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(avatar_image, "MAX_PIXELS", 100)
    with pytest.raises(avatar_image.InvalidAvatar, match="too many pixels"):
        avatar_image.process(photo((20, 20)))


def test_saved_then_removed_under_the_media_folder(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "MEDIA_ROOT", str(tmp_path))
    user_id = uuid4()
    relative = avatar_image.save(user_id, b"RIFF....WEBP")
    assert relative.startswith(f"avatars/{user_id.hex}-") and relative.endswith(".webp")
    assert (tmp_path / relative).read_bytes() == b"RIFF....WEBP"
    avatar_image.remove(relative)
    assert not (tmp_path / relative).exists()
    avatar_image.remove("../outside.webp")  # never anything outside the media folder
    avatar_image.remove(None)
