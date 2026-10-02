"""Accounts and farm members: edit, deactivate instead of delete, invitations."""

from __future__ import annotations

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_password_hash
from tests.integration.conftest import MakeUser, Setting, auth, requires_database

pytestmark = requires_database


async def test_administrator_edits_and_deactivates_accounts(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    admin = await make_user(superuser=True)
    worker = await make_user("FARM_WORKER", setting.home)
    other = await make_user(email="taken@test.farmpulse")
    worker.hashed_password = get_password_hash("Ouvrier-2026!")
    await db.commit()
    admin_headers, worker_id, worker_email = auth(admin), str(worker.id), worker.email
    worker_headers = auth(worker)

    edited = await api.patch(
        f"/users/{worker_id}",
        json={"full_name": "Salah Ouvrier", "phone": "+216 22 000 111"},
        headers=admin_headers,
    )
    assert edited.status_code == 200, edited.text
    assert (edited.json()["full_name"], edited.json()["phone"]) == (
        "Salah Ouvrier",
        "+216 22 000 111",
    )
    taken = await api.patch(
        f"/users/{worker_id}", json={"email": other.email}, headers=admin_headers
    )
    assert taken.status_code == 409
    self_off = await api.patch(
        f"/users/{admin.id}", json={"is_active": False}, headers=admin_headers
    )
    assert self_off.status_code == 409

    off = await api.patch(f"/users/{worker_id}", json={"is_active": False}, headers=admin_headers)
    assert off.status_code == 200 and off.json()["is_active"] is False
    # A deactivated account can neither sign in nor use a token it still holds.
    login = await api.post(
        "/auth/login", data={"username": worker_email, "password": "Ouvrier-2026!"}
    )
    assert login.status_code == 401
    assert (await api.get("/me", headers=worker_headers)).status_code == 401
    on = await api.patch(f"/users/{worker_id}", json={"is_active": True}, headers=admin_headers)
    assert on.json()["is_active"] is True
    assert (await api.get("/me", headers=worker_headers)).status_code == 200

    # Only the administrator manages accounts.
    assert (
        await api.patch(f"/users/{worker_id}", json={"full_name": "X Y"}, headers=worker_headers)
    ).status_code == 403


async def test_accounts_with_a_history_are_not_deleted(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = await make_user(superuser=True)
    vet = await make_user("VETERINARIAN", setting.home)
    fresh = await make_user("FARM_WORKER", setting.home)
    admin_headers = auth(admin)
    diagnosis = await api.post(
        f"/animals/{setting.animal.id}/diagnoses",
        json={"diagnosis": "MASTITIS", "severity": "MILD"},
        headers=auth(vet),
    )
    assert diagnosis.status_code == 201

    kept = await api.delete(f"/users/{vet.id}", headers=admin_headers)
    assert kept.status_code == 409 and "deactivate" in kept.json()["detail"]
    # A membership alone is not a history: that account can go.
    assert (await api.delete(f"/users/{fresh.id}", headers=admin_headers)).status_code == 204


async def test_owner_deactivates_and_removes_members_including_the_veterinarian(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    other_owner = await make_user("FARM_OWNER", setting.home)
    manager = await make_user("FARM_MANAGER", setting.home)
    worker = await make_user("FARM_WORKER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    farm = f"/farms/{setting.home.id}/members"
    owner_headers, worker_headers = auth(owner), auth(worker)
    animal = f"/animals/{setting.animal.id}"

    off = await api.patch(
        f"{farm}/{worker.id}/status", json={"active": False}, headers=owner_headers
    )
    assert off.status_code == 200 and off.json()["active"] is False
    assert (await api.get(animal, headers=worker_headers)).status_code == 403
    listed = (await api.get(farm, headers=owner_headers)).json()
    assert any(member["user_id"] == str(worker.id) and not member["active"] for member in listed)
    on = await api.patch(f"{farm}/{worker.id}/status", json={"active": True}, headers=owner_headers)
    assert on.json()["active"] is True
    assert (await api.get(animal, headers=worker_headers)).status_code == 200

    # The owner can take the veterinarian off the farm, but not edit that account.
    assert (
        await api.patch(f"{farm}/{vet.id}/status", json={"active": False}, headers=owner_headers)
    ).status_code == 200
    rename = await api.patch(
        f"{farm}/{vet.id}", json={"full_name": "Autre nom"}, headers=owner_headers
    )
    assert rename.status_code == 403
    assert (await api.delete(f"{farm}/{vet.id}", headers=owner_headers)).status_code == 204

    # Never oneself, never another owner; the manager does not deactivate.
    assert (
        await api.patch(f"{farm}/{owner.id}/status", json={"active": False}, headers=owner_headers)
    ).status_code == 403
    assert (
        await api.patch(
            f"{farm}/{other_owner.id}/status", json={"active": False}, headers=owner_headers
        )
    ).status_code == 403
    assert (
        await api.patch(f"{farm}/{worker.id}/status", json={"active": False}, headers=auth(manager))
    ).status_code == 403


async def test_owner_lists_and_cancels_pending_invitations(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = await make_user("FARM_OWNER", setting.home)
    manager = await make_user("FARM_MANAGER", setting.home)
    url = f"/farms/{setting.home.id}/invitations"
    headers = auth(owner)

    created = await api.post(url, json={"role_name": "VETERINARIAN"}, headers=headers)
    code = created.json()["code"]
    pending = (await api.get(url, headers=headers)).json()
    assert [(item["id"], item["role_name"]) for item in pending] == [
        (created.json()["id"], "VETERINARIAN")
    ]
    assert "code" not in pending[0]  # shown once only, at creation
    assert (await api.get(url, headers=auth(manager))).status_code == 403

    assert (await api.delete(f"{url}/{created.json()['id']}", headers=headers)).status_code == 204
    assert (await api.get(url, headers=headers)).json() == []
    assert (await api.get(f"/invitations/{code}")).status_code == 404


async def test_new_accounts_keep_their_phone_and_still_need_an_email(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = await make_user(superuser=True)
    owner = await make_user("FARM_OWNER", setting.home)

    created = await api.post(
        "/users",
        json={
            "email": "nouveau@farm.tn",
            "full_name": "Nouveau Compte",
            "phone": " +216 20 000 000 ",
            "password": "motdepasse1",
            "role_names": ["FARM_WORKER"],
        },
        headers=auth(admin),
    )
    assert created.status_code == 201, created.text
    assert created.json()["phone"] == "+216 20 000 000"

    employee = await api.post(
        f"/farms/{setting.home.id}/employees",
        json={
            "email": "employe@farm.tn",
            "full_name": "Employé Tel",
            "phone": "+216 21 111 111",
            "password": "motdepasse1",
        },
        headers=auth(owner),
    )
    assert employee.status_code == 201, employee.text
    assert employee.json()["phone"] == "+216 21 111 111"

    # The e-mail stays the login: an account without one is refused.
    no_email = await api.post(
        "/users",
        json={"full_name": "Sans Mail", "password": "motdepasse1", "role_names": []},
        headers=auth(admin),
    )
    assert no_email.status_code == 422


async def test_only_owners_and_veterinarians_work_on_several_farms(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    admin = auth(await make_user(superuser=True))
    worker = await make_user("FARM_WORKER", setting.home)
    vet = await make_user("VETERINARIAN", setting.home)
    owner = await make_user("FARM_OWNER", setting.home)
    members = f"/farms/{setting.other.id}/members"
    for account, role, expected in (
        (worker, "FARM_WORKER", 409),
        (worker, "FARM_MANAGER", 409),
        (vet, "VETERINARIAN", 200),
        (owner, "FARM_OWNER", 200),
    ):
        answer = await api.put(
            members, json={"user_id": str(account.id), "role_name": role}, headers=admin
        )
        assert answer.status_code == expected, (role, answer.text)
    # Once removed from its farm, the worker may join another one.
    home_members = f"/farms/{setting.home.id}/members/{worker.id}/status"
    assert (await api.patch(home_members, json={"active": False}, headers=admin)).status_code == 200
    moved = await api.put(
        members, json={"user_id": str(worker.id), "role_name": "FARM_WORKER"}, headers=admin
    )
    assert moved.status_code == 200, moved.text


async def test_the_owner_manages_every_role_but_never_names_an_owner(
    api: AsyncClient, setting: Setting, make_user: MakeUser
) -> None:
    owner = auth(await make_user("FARM_OWNER", setting.home))
    employees = f"/farms/{setting.home.id}/employees"
    for number, role in enumerate(("VETERINARIAN", "READ_ONLY", "FARM_MANAGER")):
        created = await api.post(
            employees,
            json={
                "email": f"role-{number}@test.farmpulse",
                "full_name": f"Compte {role}",
                "password": "Bonjour-2026!",
                "role_name": role,
            },
            headers=owner,
        )
        assert created.status_code == 201, (role, created.text)
    refused = await api.post(
        employees,
        json={
            "email": "second-owner@test.farmpulse",
            "full_name": "Autre propriétaire",
            "password": "Bonjour-2026!",
            "role_name": "FARM_OWNER",
        },
        headers=owner,
    )
    assert refused.status_code == 403
    manager_id = created.json()["user_id"]
    promoted = await api.patch(
        f"/farms/{setting.home.id}/members/{manager_id}",
        json={"role_name": "FARM_OWNER"},
        headers=owner,
    )
    assert promoted.status_code == 403


async def test_the_farm_shows_an_active_owner_or_none(
    api: AsyncClient, db: AsyncSession, setting: Setting, make_user: MakeUser
) -> None:
    admin = auth(await make_user(superuser=True))
    first = await make_user(email="first-owner@test.farmpulse")
    second = await make_user(email="second-owner@test.farmpulse")
    first.full_name, second.full_name = "Premier propriétaire", "Second propriétaire"
    await db.commit()
    members = f"/farms/{setting.other.id}/members"
    for account in (first, second):
        named = await api.put(
            members, json={"user_id": str(account.id), "role_name": "FARM_OWNER"}, headers=admin
        )
        assert named.status_code == 200, named.text
    farm = (await api.get(f"/farms/{setting.other.id}", headers=admin)).json()
    assert farm["owner_name"] == "Second propriétaire"  # the latest named is shown
    # The shown owner leaves: another active owner is shown.
    status = f"{members}/{second.id}/status"
    assert (await api.patch(status, json={"active": False}, headers=admin)).status_code == 200
    farm = (await api.get(f"/farms/{setting.other.id}", headers=admin)).json()
    assert farm["owner_name"] != "Second propriétaire"
