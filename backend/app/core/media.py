"""File storage for documents: type detection, safe paths, thumbnails, photos → PDF.

Files live under MEDIA_ROOT as <farm_id>/<yyyy>/<mm>/<uuid>.<ext>; the database only
keeps that relative path. Nothing here trusts a file name or a declared type.
"""

from __future__ import annotations

import io
import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID, uuid4

from PIL import Image, ImageOps

from app.core.config import get_settings

PDF = "application/pdf"
JPEG = "image/jpeg"
PNG = "image/png"
EXTENSIONS = {PDF: "pdf", JPEG: "jpg", PNG: "png"}
THUMBNAIL_SIZE = 320
SCAN_MAX_SIDE = 2000  # pixels: readable A4 at ~180 dpi, a few hundred KB per page
# Refuse images that would decompress into huge bitmaps (≈ 12 000 × 12 000).
Image.MAX_IMAGE_PIXELS = 144_000_000


class InvalidFile(ValueError):
    """The content is not an accepted PDF, JPEG or PNG."""


def media_root() -> Path:
    return Path(get_settings().MEDIA_ROOT).resolve()


def max_upload_bytes() -> int:
    return get_settings().MAX_UPLOAD_MB * 1024 * 1024


def detect_type(content: bytes) -> str | None:
    """The real type, from the file's first bytes (its « magic number »)."""
    if content.startswith(b"%PDF-"):
        return PDF
    if content.startswith(b"\xff\xd8\xff"):
        return JPEG
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return PNG
    return None


def check_content(content: bytes) -> tuple[str, int | None]:
    """Validate a file; return its type and, for a PDF, its page count."""
    mime = detect_type(content)
    if mime is None:
        raise InvalidFile("Only PDF, JPEG and PNG files are accepted")
    if mime == PDF:
        return mime, _pdf_page_count(content)
    try:
        with Image.open(io.BytesIO(content)) as image:
            image.verify()
    except (OSError, Image.DecompressionBombError, SyntaxError) as error:
        raise InvalidFile("This image is damaged or too large") from error
    return mime, None


def _pdf_page_count(content: bytes) -> int:
    import pypdfium2

    try:
        document = pypdfium2.PdfDocument(content)
    except pypdfium2.PdfiumError as error:
        raise InvalidFile("This PDF is damaged or protected") from error
    try:
        return len(document)
    finally:
        document.close()


def save(farm_id: UUID, content: bytes, mime: str, *, suffix: str = "") -> str:
    """Write the file atomically; return its path relative to MEDIA_ROOT."""
    now = datetime.now(timezone.utc)
    relative = Path(str(farm_id), f"{now:%Y}", f"{now:%m}", f"{uuid4().hex}{suffix}")
    relative = relative.with_suffix(relative.suffix + "." + EXTENSIONS.get(mime, "jpg"))
    target = media_root() / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(target.suffix + ".part")
    temporary.write_bytes(content)
    os.replace(temporary, target)
    return relative.as_posix()


def resolve(relative: str) -> Path:
    """Absolute path of a stored file, refusing anything outside MEDIA_ROOT."""
    root = media_root()
    path = (root / relative).resolve()
    if root not in path.parents:
        raise InvalidFile("Invalid stored path")
    return path


def thumbnail(content: bytes, mime: str) -> bytes | None:
    """A small JPEG preview (first page of a PDF); None when it cannot be drawn."""
    try:
        if mime == PDF:
            import pypdfium2

            document = pypdfium2.PdfDocument(content)
            try:
                page = document[0]
                scale = THUMBNAIL_SIZE / max(page.get_width(), page.get_height())
                image = page.render(scale=max(scale, 0.1)).to_pil()
            finally:
                document.close()
        else:
            image = ImageOps.exif_transpose(Image.open(io.BytesIO(content)))
        image = image.convert("RGB")
        image.thumbnail((THUMBNAIL_SIZE, THUMBNAIL_SIZE))
        output = io.BytesIO()
        image.save(output, "JPEG", quality=80, optimize=True)
        return output.getvalue()
    except Exception:  # a preview is a convenience: never block the upload
        return None


def images_to_pdf(photos: list[bytes]) -> bytes:
    """Assemble phone photos (one per page) into a single compact PDF."""
    pages = []
    for content in photos:
        if detect_type(content) not in (JPEG, PNG):
            raise InvalidFile("A scan is made of JPEG or PNG photos")
        try:
            image = ImageOps.exif_transpose(Image.open(io.BytesIO(content)))
            image = image.convert("RGB")
        except (OSError, Image.DecompressionBombError, SyntaxError) as error:
            raise InvalidFile("A photo of the scan is damaged or too large") from error
        image.thumbnail((SCAN_MAX_SIDE, SCAN_MAX_SIDE))
        pages.append(image)
    output = io.BytesIO()
    pages[0].save(
        output, "PDF", save_all=True, append_images=pages[1:], resolution=150.0, quality=80
    )
    return output.getvalue()
