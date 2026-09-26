"""French wording of the codes printed in generated PDFs (one place, like the frontend's i18n)."""

from __future__ import annotations

LABELS: dict[str, dict[str, str]] = {
    "species": {"COW": "Bovin", "SHEEP": "Ovin", "GOAT": "Caprin"},
    "sex": {"FEMALE": "Femelle", "MALE": "Mâle"},
    "status": {
        "ACTIVE": "Actif",
        "SICK": "Malade",
        "PREGNANT": "Gestante",
        "LACTATING": "En lactation",
        "QUARANTINED": "En quarantaine",
        "SOLD": "Vendu",
        "DECEASED": "Mort",
        "MISSING": "Disparu",
    },
    "origin": {"ACQUIRED": "Acheté", "BORN_ON_FARM": "Né à la ferme", "ANCESTOR": "Ancêtre"},
    "diagnosis": {
        "MASTITIS": "Mammite",
        "LAMENESS": "Boiterie",
        "KETOSIS": "Acétonémie",
        "MILK_FEVER": "Fièvre de lait",
        "METRITIS": "Métrite",
        "PNEUMONIA": "Pneumonie",
        "DIGESTIVE_DISORDER": "Trouble digestif",
        "HEAT": "Chaleurs",
        "OTHER": "Autre",
        "FALSE_ALARM": "Fausse alerte",
    },
    "severity": {"MILD": "Légère", "MODERATE": "Modérée", "SEVERE": "Grave"},
    "route": {
        "ORAL": "Orale",
        "INTRAMUSCULAR": "Intramusculaire",
        "INTRAVENOUS": "Intraveineuse",
        "SUBCUTANEOUS": "Sous-cutanée",
        "INTRAMAMMARY": "Intramammaire",
        "INTRAUTERINE": "Intra-utérine",
        "TOPICAL": "Locale",
        "OTHER": "Autre",
    },
    "reproduction": {
        "HEAT": "Chaleur",
        "INSEMINATION": "Insémination",
        "PREGNANCY_CHECK": "Diagnostic de gestation",
        "CALVING": "Vêlage",
        "DRY_OFF": "Tarissement",
        "ABORTION": "Avortement",
        "MATING": "Saillie",
        "PREGNANCY": "Gestation",
        "BIRTH": "Mise bas",
        "LACTATION": "Lactation",
    },
    "outcome": {"POSITIVE": "Positif", "NEGATIVE": "Négatif"},
    "movement": {"ENTRY": "Entrée", "SALE": "Vente", "CULL": "Réforme", "DEATH": "Mort"},
    "screening": {
        "PENDING": "En attente",
        "NEGATIVE": "Négatif",
        "POSITIVE": "Positif",
        "DOUBTFUL": "Douteux",
    },
    "quarter": {
        "FL": "Avant gauche",
        "FR": "Avant droit",
        "RL": "Arrière gauche",
        "RR": "Arrière droit",
    },
    "limb": {
        "FL": "Antérieur gauche",
        "FR": "Antérieur droit",
        "HL": "Postérieur gauche",
        "HR": "Postérieur droit",
    },
    "alert_severity": {"INFO": "Information", "WARNING": "À surveiller", "CRITICAL": "Alerte"},
    "alert_type": {
        "LOW_BATTERY": "Batterie faible",
        "FARM_BOUNDARY_EXIT": "Sortie du périmètre",
        "RESTRICTED_ZONE_ENTRY": "Entrée en zone interdite",
        "CROSS_FARM_MESSAGE": "Message d'une autre ferme",
    },
    "verdict": {"CONFIRMED": "Confirmée", "REJECTED": "Infirmée"},
    "role": {
        "VETERINARIAN": "Vétérinaire",
        "FARM_OWNER": "Propriétaire",
        "FARM_MANAGER": "Gérant",
        "FARM_WORKER": "Ouvrier",
        "SYSTEM_ADMIN": "Administrateur",
    },
}


def label(code: str | None, group: str) -> str:
    """French label of a code; unknown codes stay readable (« HOLSTEIN » → « Holstein »)."""
    if code is None:
        return "—"
    return LABELS.get(group, {}).get(code) or code.replace("_", " ").capitalize()
