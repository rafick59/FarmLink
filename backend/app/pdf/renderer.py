"""HTML (Jinja2) → PDF (WeasyPrint), fully offline: logo and styles are embedded.

WeasyPrint needs the Pango/GTK libraries. Docker images and the Raspberry Pi have
them; on Windows, install MSYS2 + Pango and (optionally) point
WEASYPRINT_DLL_DIRECTORIES at their « bin » folder in .env.
"""

from __future__ import annotations

import os
import sys
from datetime import date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.core.config import get_settings
from app.core.exceptions import FarmPulseError
from app.core.time import FARM_TIMEZONE
from app.pdf import labels

TEMPLATES = Path(__file__).parent / "templates"
# Default MSYS2 location on Windows (winget install MSYS2.MSYS2 + pacman … pango).
MSYS2_BIN = Path(r"C:\msys64\mingw64\bin")


class PdfUnavailable(FarmPulseError):
    """The PDF engine (WeasyPrint + Pango) is not installed on this server."""


def _date(value: date | datetime | None, with_time: bool = False) -> str:
    if value is None:
        return "—"
    if isinstance(value, datetime):
        local = value.astimezone(ZoneInfo(FARM_TIMEZONE))
        return local.strftime("%d/%m/%Y %H:%M" if with_time else "%d/%m/%Y")
    return value.strftime("%d/%m/%Y")


def _number(value: float | int | None, digits: int = 1) -> str:
    if value is None:
        return "—"
    text = f"{value:.{digits}f}".rstrip("0").rstrip(".") if digits else str(round(value))
    return text.replace(".", ",")


environment = Environment(
    loader=FileSystemLoader(TEMPLATES),
    autoescape=select_autoescape(["html"]),
    trim_blocks=True,
    lstrip_blocks=True,
)
environment.filters["date"] = _date
environment.filters["datetime"] = lambda value: _date(value, with_time=True)
environment.filters["num"] = _number
environment.filters["label"] = labels.label
environment.globals["dash"] = "—"


def _prepare_libraries() -> None:
    configured = get_settings().WEASYPRINT_DLL_DIRECTORIES
    if configured:
        os.environ.setdefault("WEASYPRINT_DLL_DIRECTORIES", configured)
    elif sys.platform == "win32" and MSYS2_BIN.is_dir():
        os.environ.setdefault("WEASYPRINT_DLL_DIRECTORIES", str(MSYS2_BIN))


def render_html(template: str, context: dict[str, Any]) -> str:
    return environment.get_template(template).render(**context)


def render_pdf(template: str, context: dict[str, Any]) -> bytes:
    html = render_html(template, context)
    _prepare_libraries()
    try:
        from weasyprint import HTML
    except OSError as error:  # Pango / GTK missing
        raise PdfUnavailable(
            "PDF generation needs WeasyPrint's Pango libraries on this server "
            "(see WEASYPRINT_DLL_DIRECTORIES in .env)"
        ) from error
    return HTML(string=html, base_url=str(TEMPLATES)).write_pdf()
