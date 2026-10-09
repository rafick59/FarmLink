"""Profile photos: checked, cleaned and re-encoded before they are kept.

Nothing of the sent file is served as is:
- its real type comes from its first bytes (JPEG, PNG or WebP only), never its name;
- its size in pixels is checked before decoding (decompression bombs);
- the EXIF rotation is applied, then every metadata (GPS position of a phone photo…) is dropped;
- it is cropped to a centred square of AVATAR_SIDE pixels and re-encoded in WebP;
- it is kept under MEDIA_ROOT/avatars, named after its account and its content.
"""

from __future__ import annotations

import hashlib
import io
import os
from pathlib import Path
from uuid import UUID

from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import get_settings
from app.core.media import media_root

JPEG, PNG, WEBP = "image/jpeg", "image/png", "image/webp"
FOLDER = "avatars"
MAX_PIXELS = 50_000_000  # a 50-megapixel phone photo at most
QUALITY = 85


class InvalidAvatar(ValueError):
    """Not an accepted image, damaged, or too big to open safely."""


def max_bytes() -> int:
    return get_settings().AVATAR_MAX_MB * 1024 * 1024


def detect_type(content: bytes) -> str | None:
    """The real type, from the file's first bytes (its « magic number »)."""
    if content.startswith(b"\xff\xd8\xff"):
        return JPEG
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return PNG
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return WEBP
    return None


def process(content: bytes) -> bytes:
    """The photo as a square WebP, without any metadata."""
    if detect_type(content) is None:
        raise InvalidAvatar("Only JPEG, PNG and WebP images are accepted")
    try:
        image: Image.Image = Image.open(io.BytesIO(content))
        width, height = image.size  # read from the header: nothing decoded yet
        if width * height > MAX_PIXELS:
            raise InvalidAvatar(
                f"This image has too many pixels ({width} × {height}); "
                f"{MAX_PIXELS // 1_000_000} megapixels at most"
            )
        image = ImageOps.exif_transpose(image)  # before the EXIF goes away
        image.load()
    except InvalidAvatar:
        raise
    except Image.DecompressionBombError as error:
        raise InvalidAvatar("This image has too many pixels to be opened safely") from error
    except (OSError, UnidentifiedImageError, SyntaxError) as error:
        raise InvalidAvatar("This image is damaged or cannot be read") from error

    has_alpha = image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info
    image = image.convert("RGBA" if has_alpha else "RGB")
    side = get_settings().AVATAR_SIDE
    image = ImageOps.fit(image, (side, side), Image.Resampling.LANCZOS)
    output = io.BytesIO()
    # A new file: no EXIF, no XMP, no ICC profile goes with it.
    image.save(output, "WEBP", quality=QUALITY, method=4)
    return output.getvalue()


def save(user_id: UUID, content: bytes) -> str:
    """Write the WebP atomically; return its path relative to MEDIA_ROOT."""
    file_hash = hashlib.sha256(content).hexdigest()[:16]
    relative = Path(FOLDER, f"{user_id.hex}-{file_hash}.webp")
    target = media_root() / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".part")
    temporary.write_bytes(content)
    os.replace(temporary, target)
    return relative.as_posix()


def remove(relative: str | None) -> None:
    """Delete a stored photo; a missing file is not an error."""
    if not relative:
        return
    root = media_root()
    path = (root / relative).resolve()
    if root in path.parents:
        path.unlink(missing_ok=True)
