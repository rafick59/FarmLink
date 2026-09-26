"""PDF templates render French labels, farm dates and escape what users typed.

These tests only build the HTML: they run even where WeasyPrint's Pango is missing.
"""

from datetime import date, datetime, timezone
from types import SimpleNamespace

from app.pdf.labels import label
from app.pdf.renderer import render_html

FARM = SimpleNamespace(name="North Valley Farm", city="Utique", address="Route de Bizerte")
AUTHOR = SimpleNamespace(full_name="Dr Test", phone="+216 20 000 000")
ANIMAL = SimpleNamespace(
    ear_tag="TN-001",
    work_number="42",
    name="<script>alert(1)</script>",
    species="COW",
    breed="HOLSTEIN",
    sex="FEMALE",
    birth_date=date(2021, 2, 1),
    status="ACTIVE",
    entry_date=date(2021, 2, 1),
    origin="BORN_ON_FARM",
    father_ref=None,
)
COMMON = {
    "farm": FARM,
    "author": AUTHOR,
    "number": "FP-2026-000007",
    "title": "Ordonnance — TN-001",
    # 23:30 UTC is already the next day in Tunis (UTC+1).
    "generated_at": datetime(2026, 9, 25, 23, 30, tzinfo=timezone.utc),
}


def test_labels_are_french_and_unknown_codes_stay_readable() -> None:
    assert label("MASTITIS", "diagnosis") == "Mammite"
    assert label("INTRAMAMMARY", "route") == "Intramammaire"
    assert label("HOLSTEIN", "breed") == "Holstein"
    assert label(None, "diagnosis") == "—"


def test_prescription_html() -> None:
    treatment = SimpleNamespace(
        product="Mastijet Forte",
        route="INTRAMAMMARY",
        dose="1 injecteur / quartier",
        start_date=date(2026, 9, 24),
        end_date=date(2026, 9, 26),
        milk_withdrawal_days=3,
        meat_withdrawal_days=7,
        milk_free_on=date(2026, 9, 29),
        meat_free_on=date(2026, 10, 3),
        notes=None,
    )
    html = render_html(
        "prescription.html",
        {
            **COMMON,
            "animal": ANIMAL,
            "treatment": treatment,
            "days": 3,
            "vet": AUTHOR,
            "diagnosis": None,
        },
    )

    assert "FP-2026-000007" in html and "Édité le 26/09/2026 00:30" in html
    assert "Intramammaire" in html and "29/09/2026" in html and "3 jours" in html
    # What users type is escaped, never executed.
    assert "<script>" not in html and "&lt;script&gt;" in html
    assert "ne remplace pas l'avis du vétérinaire" in html.replace("&#39;", "'")


def test_withdrawals_html_without_items() -> None:
    html = render_html("withdrawals.html", {**COMMON, "day": date(2026, 9, 26), "items": []})
    assert "Aucun lait ni aucune viande à écarter" in html
