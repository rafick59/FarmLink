"""The farm map's background image: checked, cleaned and re-encoded before it is kept.

Nothing of the sent file is served as is:
- its real type comes from its first bytes (JPEG, PNG, WebP or TIFF only), never its name;
- its size in pixels is checked before decoding (decompression bombs);
- the EXIF rotation is applied, the GPS position and the drone's gimbal angle are read
  (pre-positioning, oblique photo warning), then every metadata is dropped;
- it is shrunk to MAP_BACKGROUND_MAX_SIDE and re-encoded in WebP;
- it is named after its content (SHA-256), outside any folder a web server shows.
"""

from __future__ import annotations

import hashlib
import io
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from uuid import UUID

from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import get_settings

JPEG, PNG, WEBP, TIFF = "image/jpeg", "image/png", "image/webp", "image/tiff"
GPS_IFD = 0x8825
# A photo taken looking straight down has a gimbal pitch near −90°; beyond this it is oblique.
VERTICAL_WITHIN_DEGREES = 10
GIMBAL_PITCH = re.compile(rb'GimbalPitchDegree(?:="|>)\s*([-+]?\d+(?:\.\d+)?)')
LOWEST_QUALITY = 60


class InvalidImage(ValueError):
    """Not an accepted image, damaged, or too big to open safely."""


@dataclass(frozen=True)
class MapImage:
    content: bytes  # WebP, without any metadata
    file_hash: str
    width: int
    height: int
    gps: dict[str, float] | None  # {"lat", "lon"} read from the EXIF, before removing it
    gimbal_pitch: float | None  # degrees (−90 = looking straight down)

    @property
    def oblique(self) -> bool:
        pitch = self.gimbal_pitch
        return pitch is not None and abs(pitch + 90) > VERTICAL_WITHIN_DEGREES


def detect_type(content: bytes) -> str | None:
    """The real type, from the file's first bytes (its « magic number »)."""
    if content.startswith(b"\xff\xd8\xff"):
        return JPEG
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return PNG
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return WEBP
    if content[:4] in (b"II*\x00", b"MM\x00*"):
        return TIFF
    return None


def _rational(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError, ZeroDivisionError):
        numerator, denominator = value
        return float(numerator) / float(denominator)


def _degrees(parts: Any, reference: Any) -> float:
    degrees, minutes, seconds = (_rational(part) for part in parts)
    value = degrees + minutes / 60 + seconds / 3600
    return -value if str(reference).upper() in ("S", "W") else value


def read_gps(image: Image.Image) -> dict[str, float] | None:
    """The EXIF GPS position (drone, phone), or None."""
    try:
        gps = image.getexif().get_ifd(GPS_IFD)
        lat = _degrees(gps[2], gps.get(1, "N"))
        lon = _degrees(gps[4], gps.get(3, "E"))
    except (KeyError, TypeError, ValueError, ZeroDivisionError, AttributeError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (lat == 0 and lon == 0):
        return None
    return {"lat": round(lat, 7), "lon": round(lon, 7)}


def read_gimbal_pitch(content: bytes) -> float | None:
    """The drone's camera angle, from the XMP written by DJI drones (and others alike)."""
    match = GIMBAL_PITCH.search(content[: 256 * 1024])
    return float(match.group(1)) if match else None


def process(content: bytes) -> MapImage:
    settings = get_settings()
    if detect_type(content) is None:
        raise InvalidImage("Only JPEG, PNG, WebP and TIFF images are accepted")
    try:
        image: Image.Image = Image.open(io.BytesIO(content))
        width, height = image.size  # read from the header: nothing decoded yet
        if width * height > settings.MAP_BACKGROUND_MAX_PIXELS:
            raise InvalidImage(
                f"This image has too many pixels ({width} × {height}); "
                f"{settings.MAP_BACKGROUND_MAX_PIXELS // 1_000_000} megapixels at most"
            )
        gps = read_gps(image)
        image = ImageOps.exif_transpose(image)  # before the EXIF goes away
        image.load()
    except InvalidImage:
        raise
    except Image.DecompressionBombError as error:
        raise InvalidImage("This image has too many pixels to be opened safely") from error
    except (OSError, UnidentifiedImageError, SyntaxError) as error:
        raise InvalidImage("This image is damaged or cannot be read") from error

    has_alpha = image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info
    image = image.convert("RGBA" if has_alpha else "RGB")
    side = settings.MAP_BACKGROUND_MAX_SIDE
    if max(image.size) > side:
        image.thumbnail((side, side), Image.Resampling.LANCZOS)

    quality = settings.MAP_BACKGROUND_WEBP_QUALITY
    target = settings.MAP_BACKGROUND_TARGET_MB * 1024 * 1024
    while True:
        output = io.BytesIO()
        # A new file: no EXIF, no XMP, no ICC profile goes with it.
        image.save(output, "WEBP", quality=quality, method=4)
        encoded = output.getvalue()
        if len(encoded) <= target or quality <= LOWEST_QUALITY:
            break
        quality -= 10
    return MapImage(
        content=encoded,
        file_hash=hashlib.sha256(encoded).hexdigest(),
        width=image.width,
        height=image.height,
        gps=gps,
        gimbal_pitch=read_gimbal_pitch(content),
    )


# --- storage ---------------------------------------------------------------------------


def folder() -> Path:
    return Path(get_settings().MAP_BACKGROUND_DIR).resolve()


def relative_path(farm_id: UUID, file_hash: str) -> str:
    if not re.fullmatch(r"[0-9a-f]{64}", file_hash):
        raise InvalidImage("Invalid image name")
    return f"{farm_id}/{file_hash}.webp"


def save(farm_id: UUID, image: MapImage) -> str:
    """Written atomically; the same image sent twice is the same file."""
    relative = relative_path(farm_id, image.file_hash)
    target = folder() / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists():
        temporary = target.with_suffix(".part")
        temporary.write_bytes(image.content)
        os.replace(temporary, target)
    return relative


def resolve(farm_id: UUID, file_hash: str) -> Path:
    root = folder()
    path = (root / relative_path(farm_id, file_hash)).resolve()
    if root not in path.parents:
        raise InvalidImage("Invalid stored path")
    return path


def delete(farm_id: UUID, file_hash: str) -> None:
    try:
        resolve(farm_id, file_hash).unlink(missing_ok=True)
    except (InvalidImage, OSError):
        pass
