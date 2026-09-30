"""The farm map's background image: checked, cleaned, re-encoded; the 4-point setting."""

from __future__ import annotations

import io
from collections.abc import Iterator

import pytest
from PIL import Image

from app.core import homography, map_image
from app.core.config import get_settings


@pytest.fixture
def settings() -> Iterator[object]:
    settings = get_settings()
    saved = {
        name: getattr(settings, name)
        for name in (
            "MAP_BACKGROUND_MAX_PIXELS",
            "MAP_BACKGROUND_MAX_SIDE",
            "MAP_BACKGROUND_TARGET_MB",
        )
    }
    yield settings
    for name, value in saved.items():
        setattr(settings, name, value)


def picture(size: tuple[int, int], kind: str = "JPEG", **options: object) -> bytes:
    """A landscape picture: red on the left half, blue on the right."""
    image = Image.new("RGB", size, "blue")
    image.paste("red", (0, 0, size[0] // 2, size[1]))
    output = io.BytesIO()
    image.save(output, kind, **options)
    return output.getvalue()


def drone_photo(pitch: str = "-90.0") -> bytes:
    """A JPEG as a drone writes it: rotated (EXIF orientation 6), GPS, gimbal angle (XMP)."""
    exif = Image.Exif()
    exif[0x0112] = 6  # to be turned 90° clockwise to be seen upright
    exif[map_image.GPS_IFD] = {
        1: "N",
        2: (36.0, 48.0, 23.4),
        3: "E",
        4: (10.0, 10.0, 53.4),
    }
    content = picture((400, 200), exif=exif.tobytes())
    xmp = (
        b"http://ns.adobe.com/xap/1.0/\x00"
        + b"<x:xmpmeta><rdf:Description "
        + f'drone-dji:GimbalPitchDegree="{pitch}"/></x:xmpmeta>'.encode()
    )
    segment = b"\xff\xe1" + (len(xmp) + 2).to_bytes(2, "big") + xmp
    return content[:2] + segment + content[2:]


def opened(content: bytes) -> Image.Image:
    return Image.open(io.BytesIO(content))


def test_the_real_type_is_read_from_the_first_bytes() -> None:
    assert map_image.detect_type(picture((10, 10))) == map_image.JPEG
    assert map_image.detect_type(picture((10, 10), "PNG")) == map_image.PNG
    assert map_image.detect_type(picture((10, 10), "WEBP")) == map_image.WEBP
    assert map_image.detect_type(picture((10, 10), "TIFF")) == map_image.TIFF
    assert map_image.detect_type(b"GIF89a....") is None


def test_a_renamed_file_is_not_an_image() -> None:
    with pytest.raises(map_image.InvalidImage, match="JPEG, PNG, WebP and TIFF"):
        map_image.process(b"%PDF-1.7 this is a pdf called farm.jpg")
    with pytest.raises(map_image.InvalidImage, match="damaged"):
        map_image.process(b"\xff\xd8\xff\xe0 not really a jpeg" + b"\x00" * 50)


def test_too_many_pixels_is_refused_before_decoding(settings) -> None:
    settings.MAP_BACKGROUND_MAX_PIXELS = 100_000
    with pytest.raises(map_image.InvalidImage, match="too many pixels"):
        map_image.process(picture((500, 300), "PNG"))


def test_a_big_image_is_shrunk_and_kept_in_webp(settings) -> None:
    settings.MAP_BACKGROUND_MAX_SIDE = 500
    result = map_image.process(picture((1500, 1000), "TIFF"))
    assert (result.width, result.height) == (500, 333)
    assert map_image.detect_type(result.content) == map_image.WEBP
    assert opened(result.content).size == (500, 333)
    assert len(result.file_hash) == 64
    assert map_image.process(picture((1500, 1000), "TIFF")).file_hash == result.file_hash


def test_a_drone_photo_is_turned_upright_then_every_metadata_is_dropped() -> None:
    result = map_image.process(drone_photo())
    # 400 × 200 turned a quarter: now 200 × 400, the red half on top.
    assert (result.width, result.height) == (200, 400)
    image = opened(result.content).convert("RGB")
    red, green, blue = image.getpixel((100, 50))
    assert red > 200 and blue < 60
    assert result.gps == {
        "lat": pytest.approx(36.8065, abs=1e-4),
        "lon": pytest.approx(10.1815, abs=1e-4),
    }
    assert result.gimbal_pitch == -90.0 and not result.oblique
    assert not opened(result.content).getexif()
    assert b"GimbalPitch" not in result.content and b"Exif" not in result.content


def test_an_oblique_drone_photo_is_flagged() -> None:
    assert map_image.process(drone_photo("-45.0")).oblique
    assert not map_image.process(picture((50, 50))).oblique  # no drone angle: nothing to say


def test_the_file_is_kept_small(settings) -> None:
    settings.MAP_BACKGROUND_TARGET_MB = 0  # impossible target: the quality goes down to its floor
    noisy = Image.effect_noise((600, 600), 80).convert("RGB")
    output = io.BytesIO()
    noisy.save(output, "PNG")
    smallest = map_image.process(output.getvalue())
    settings.MAP_BACKGROUND_TARGET_MB = 3
    normal = map_image.process(output.getvalue())
    assert len(smallest.content) < len(normal.content)


# --- the 4-point setting (homography) -----------------------------------------------------

CORNERS = [(0.0, 0.0), (1000.0, 0.0), (1000.0, 500.0), (0.0, 500.0)]  # image, y going down
GROUND = [(10.18, 36.81), (10.19, 36.81), (10.19, 36.80), (10.18, 36.80)]  # lon, lat


def test_the_setting_sends_each_corner_where_it_was_put() -> None:
    matrix = homography.check_setting(CORNERS, GROUND)
    for corner, ground in zip(CORNERS, GROUND, strict=True):
        assert homography.apply(matrix, corner) == pytest.approx(ground, abs=1e-9)
    assert homography.apply(matrix, (500, 250)) == pytest.approx((10.185, 36.805), abs=1e-9)


def test_a_perspective_is_absorbed() -> None:
    trapeze = [(10.181, 36.81), (10.189, 36.81), (10.19, 36.80), (10.18, 36.80)]
    matrix = homography.check_setting(CORNERS, trapeze)
    assert homography.apply(matrix, CORNERS[1]) == pytest.approx(trapeze[1], abs=1e-9)


@pytest.mark.parametrize(
    "ground",
    [
        [GROUND[0], GROUND[2], GROUND[1], GROUND[3]],  # crossed
        [GROUND[0], GROUND[0], GROUND[2], GROUND[3]],  # two points on each other
        [(10.18, 36.81), (10.185, 36.81), (10.19, 36.81), (10.18, 36.80)],  # three in a line
        [GROUND[1], GROUND[0], GROUND[3], GROUND[2]],  # mirrored
    ],
)
def test_an_impossible_setting_is_refused(ground: list[tuple[float, float]]) -> None:
    with pytest.raises(homography.DegenerateSetting):
        homography.check_setting(CORNERS, ground)
