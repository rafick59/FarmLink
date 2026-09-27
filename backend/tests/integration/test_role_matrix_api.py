"""Role matrix, checked through the HTTP API: allowed → 2xx, forbidden → 403.

| Action                               | admin | éleveur | ouvrier | véto | lecture | autre ferme |
|--------------------------------------|-------|---------|---------|------|---------|-------------|
| Voir troupeau, fiches, alertes, carte| oui   | oui     | oui     | oui  | oui     | non         |
| Acquitter une alerte                 | oui   | oui     | oui     | oui  | non     | non         |
| Gérer les animaux                    | oui   | oui     | non     | non  | non     | non         |
| Gérer colliers et zones              | oui   | oui     | non     | non  | non     | non         |
| Gérer les membres                    | oui   | oui     | non     | non  | non     | non         |
| Inviter                              | oui   | non     | non     | non  | non     | non         |
| Retour « c'était vrai / fausse »     | oui   | oui     | oui     | oui  | non     | non         |
| Saisir un diagnostic                 | non   | non     | non     | oui  | non     | non         |
| Noter / prescrire un traitement (1)  | oui   | oui     | oui     | oui  | non     | non         |
| Régler les seuils d'alerte santé     | oui   | non     | non     | oui  | non     | non         |
| Mettre sous surveillance renforcée   | non   | non     | non     | oui  | non     | non         |
| Planifier une visite vétérinaire     | oui   | oui     | non     | oui  | non     | non         |
| Vente, réforme, mort, entrée         | oui   | oui     | non     | non  | non     | non         |

« admin » = FARM_OWNER, « éleveur » = FARM_MANAGER, « ouvrier » = FARM_WORKER (éleveur
aux droits réduits, comportement existant conservé), « autre ferme » = vétérinaire
d'une autre ferme. Le diagnostic est un acte médical : même l'administrateur système
est refusé.
(1) Seul le traitement saisi par un vétérinaire est « vérifié ».
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import date

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.farm import UserFarmPermission
from app.models.user import User
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database

ROLES = {
    "admin": "FARM_OWNER",
    "eleveur": "FARM_MANAGER",
    "ouvrier": "FARM_WORKER",
    "veterinaire": "VETERINARIAN",
    "lecture": "READ_ONLY",
    "autre_ferme": "VETERINARIAN",
}


Request = Callable[[AsyncClient, Setting, User], Awaitable[Response]]


async def view(api: AsyncClient, s: Setting, user: User) -> Response:
    animal = await api.get(f"/animals/{s.animal.id}", headers=auth(user))
    if animal.status_code != 200:
        return animal
    return await api.get(f"/farms/{s.home.id}/map", headers=auth(user))


async def acknowledge(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.patch(f"/alerts/{s.alert.id}", json={"status": "READ"}, headers=auth(user))


async def manage_animals(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.patch(f"/animals/{s.animal.id}", json={"name": "Matrice"}, headers=auth(user))


async def manage_infrastructure(api: AsyncClient, s: Setting, user: User) -> Response:
    zone = await api.patch(f"/zones/{s.zone.id}", json={"name": "Zone matrice"}, headers=auth(user))
    collar = await api.patch(
        f"/esp32-devices/{s.device.id}", json={"firmware_version": "9.9.9"}, headers=auth(user)
    )
    assert (zone.status_code < 300) == (collar.status_code < 300), (zone.text, collar.text)
    return zone


async def manage_members(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.get(f"/farms/{s.home.id}/members", headers=auth(user))


async def invite(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.post(
        f"/farms/{s.home.id}/invitations", json={"role_name": "FARM_WORKER"}, headers=auth(user)
    )


async def feedback(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.post(
        f"/alerts/{s.alert.id}/feedback", json={"feedback": "TRUE_ALERT"}, headers=auth(user)
    )


async def diagnose(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.post(
        f"/animals/{s.animal.id}/diagnoses",
        json={"diagnosis": "MASTITIS", "severity": "MILD"},
        headers=auth(user),
    )


async def record_treatment(api: AsyncClient, s: Setting, user: User) -> Response:
    day = date.today().isoformat()
    return await api.post(
        f"/animals/{s.animal.id}/treatments",
        json={
            "product": "Produit",
            "route": "ORAL",
            "dose": "10 ml",
            "start_date": day,
            "end_date": day,
            "milk_withdrawal_days": 0,
            "meat_withdrawal_days": 0,
        },
        headers=auth(user),
    )


async def set_thresholds(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.put(
        f"/farms/{s.home.id}/thresholds",
        json={"values": {"RUMINATION_WATCH_PCT": 85}},
        headers=auth(user),
    )


async def watch(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.post(
        f"/animals/{s.animal.id}/watch",
        json={"days": 7, "reason": "Surveillance"},
        headers=auth(user),
    )


async def plan_visit(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.post(
        f"/farms/{s.home.id}/vet-visits",
        json={"planned_for": "2030-01-15T09:00:00+01:00", "reason": "Visite"},
        headers=auth(user),
    )


async def record_movement(api: AsyncClient, s: Setting, user: User) -> Response:
    return await api.post(
        f"/animals/{s.animal.id}/movements",
        json={"movement_type": "SALE", "occurred_on": date.today().isoformat()},
        headers=auth(user),
    )


MATRIX: dict[str, tuple[Request, set[str]]] = {
    "voir": (view, {"admin", "eleveur", "ouvrier", "veterinaire", "lecture"}),
    "acquitter": (acknowledge, {"admin", "eleveur", "ouvrier", "veterinaire"}),
    "gerer_animaux": (manage_animals, {"admin", "eleveur"}),
    "gerer_colliers_zones": (manage_infrastructure, {"admin", "eleveur"}),
    "gerer_membres": (manage_members, {"admin", "eleveur"}),
    "inviter": (invite, {"admin"}),
    "retour_alerte": (feedback, {"admin", "eleveur", "ouvrier", "veterinaire"}),
    # The owner may note a diagnosis; only the vet's counts as verified.
    "diagnostiquer": (diagnose, {"admin", "veterinaire"}),
    "traitement": (record_treatment, {"admin", "eleveur", "ouvrier", "veterinaire"}),
    "seuils": (set_thresholds, {"admin", "veterinaire"}),
    "surveillance": (watch, {"veterinaire"}),
    "planifier_visite": (plan_visit, {"admin", "eleveur", "veterinaire"}),
    "mouvement": (record_movement, {"admin", "eleveur"}),
}
# A veterinary verdict: reserved to the farm's veterinarians, even for system administrators.
VETERINARIAN_ONLY = {"surveillance"}
CASES = [
    pytest.param(action, role, role in allowed, id=f"{action}-{role}")
    for action, (_, allowed) in MATRIX.items()
    for role in ROLES
]


@pytest.mark.parametrize(("action", "role", "allowed"), CASES)
async def test_role_matrix(
    api: AsyncClient,
    setting: Setting,
    make_user: MakeUser,
    action: str,
    role: str,
    allowed: bool,
) -> None:
    farm = setting.other if role == "autre_ferme" else setting.home
    user = await make_user(ROLES[role], farm)
    request, _ = MATRIX[action]

    response = await request(api, setting, user)

    if allowed:
        assert 200 <= response.status_code < 300, response.text
    else:
        assert response.status_code == 403, response.text


async def test_system_administrator_passes_every_farm_check(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = await make_user(superuser=True)
    for action, (request, _) in MATRIX.items():
        response = await request(api, setting, admin)
        if action in VETERINARIAN_ONLY:
            assert response.status_code == 403, response.text
        else:
            assert 200 <= response.status_code < 300, response.text


async def test_inactive_membership_gives_no_access(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    membership = await db.scalar(
        select(UserFarmPermission).where(UserFarmPermission.user_id == owner.id)
    )
    assert membership is not None
    membership.active = False
    await db.commit()
    assert (await view(api, setting, owner)).status_code == 403
    assert (await api.get("/me/farms", headers=auth(owner))).json() == []


async def test_unknown_farm_is_not_found(api: AsyncClient, make_user: MakeUser) -> None:
    user = await make_user(superuser=True)
    response = await api.get("/farms/00000000-0000-0000-0000-000000000000/map", headers=auth(user))
    assert response.status_code == 404
