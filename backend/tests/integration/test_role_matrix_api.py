"""Role matrix, checked through the HTTP API: allowed → 2xx, forbidden → 403.

| Action                               | admin | éleveur | ouvrier | véto | lecture | autre ferme |
|--------------------------------------|-------|---------|---------|------|---------|-------------|
| Voir troupeau, fiches, alertes, carte| oui   | oui     | oui     | oui  | oui     | non         |
| Acquitter une alerte                 | oui   | oui     | oui     | oui  | non     | non         |
| Gérer les animaux                    | oui   | oui     | non     | non  | non     | non         |
| Gérer colliers et zones              | oui   | oui     | non     | non  | non     | non         |
| Gérer les membres                    | oui   | oui     | non     | non  | non     | non         |
| Inviter                              | oui   | non     | non     | non  | non     | non         |

« admin » = FARM_OWNER, « éleveur » = FARM_MANAGER, « ouvrier » = FARM_WORKER (éleveur
aux droits réduits, comportement existant conservé), « autre ferme » = vétérinaire
d'une autre ferme. Diagnostic, traitement, seuils et retour « c'était vrai » arrivent
avec leurs routes (phase 3).
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timezone

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.animal import Animal, Esp32Device
from app.models.business import Alert
from app.models.farm import Farm, UserFarmPermission
from app.models.user import User
from app.models.zone import FarmZone
from tests.integration.conftest import MakeUser, auth, requires_database

pytestmark = requires_database

ROLES = {
    "admin": "FARM_OWNER",
    "eleveur": "FARM_MANAGER",
    "ouvrier": "FARM_WORKER",
    "veterinaire": "VETERINARIAN",
    "lecture": "READ_ONLY",
    "autre_ferme": "VETERINARIAN",
}


@dataclass
class Setting:
    home: Farm
    other: Farm
    animal: Animal
    device: Esp32Device
    zone: FarmZone
    alert: Alert


@pytest.fixture
async def setting(db: AsyncSession) -> Setting:
    device = await db.scalar(
        select(Esp32Device).where(Esp32Device.animal_id.is_not(None)).order_by(Esp32Device.id)
    )
    assert device is not None and device.animal_id is not None
    animal = await db.get(Animal, device.animal_id)
    home = await db.get(Farm, device.farm_id)
    other = await db.scalar(select(Farm).where(Farm.id != device.farm_id).order_by(Farm.code))
    zone = await db.scalar(select(FarmZone).where(FarmZone.farm_id == device.farm_id))
    assert animal is not None and home is not None and other is not None and zone is not None
    alert = Alert(
        farm_id=home.id,
        animal_id=animal.id,
        alert_type="TEST",
        severity="WARNING",
        title="Matrice",
        occurred_at=datetime.now(timezone.utc),
    )
    db.add(alert)
    await db.commit()
    return Setting(home, other, animal, device, zone, alert)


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


MATRIX: dict[str, tuple[Request, set[str]]] = {
    "voir": (view, {"admin", "eleveur", "ouvrier", "veterinaire", "lecture"}),
    "acquitter": (acknowledge, {"admin", "eleveur", "ouvrier", "veterinaire"}),
    "gerer_animaux": (manage_animals, {"admin", "eleveur"}),
    "gerer_colliers_zones": (manage_infrastructure, {"admin", "eleveur"}),
    "gerer_membres": (manage_members, {"admin", "eleveur"}),
    "inviter": (invite, {"admin"}),
}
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
    for request, _ in MATRIX.values():
        response = await request(api, setting, admin)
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
