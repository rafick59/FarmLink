"""Invitations and « my farms », through the HTTP API."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.animal import Animal
from app.models.business import Alert
from app.models.farm import Farm, UserFarmPermission
from app.models.invitation import FarmInvitation
from app.services.invitation_service import hash_code
from tests.integration.conftest import MakeUser, auth, requires_database

pytestmark = requires_database


async def invite(api: AsyncClient, farm: Farm, inviter, role: str = "VETERINARIAN") -> str:
    response = await api.post(
        f"/farms/{farm.id}/invitations", json={"role_name": role}, headers=auth(inviter)
    )
    assert response.status_code == 201, response.text
    return response.json()["code"]


async def test_owner_invites_a_new_veterinarian_who_creates_an_account(
    api: AsyncClient, db: AsyncSession, farms: tuple[Farm, Farm], make_user: MakeUser
) -> None:
    home, _ = farms
    owner = await make_user("FARM_OWNER", home)
    code = await invite(api, home, owner)

    preview = await api.get(f"/invitations/{code}")
    assert preview.status_code == 200
    assert preview.json()["farm_name"] == home.name
    assert preview.json()["role_name"] == "VETERINARIAN"

    accepted = await api.post(
        f"/invitations/{code.lower().replace('-', '')}/accept",
        json={
            "full_name": "Dr Test",
            "email": "vet-invite@test.farmpulse",
            "password": "Veterinaire2026!",
            "phone": "+216 20 000 000",
        },
    )
    assert accepted.status_code == 200, accepted.text
    body = accepted.json()
    assert body["role_name"] == "VETERINARIAN" and body["tokens"]["access_token"]

    member = await db.scalar(
        select(UserFarmPermission)
        .where(UserFarmPermission.farm_id == home.id)
        .order_by(UserFarmPermission.joined_at.desc())
    )
    assert member is not None and member.invited_by == owner.id
    assert member.can_manage_health and not member.can_manage_animals

    # Single use: the same code no longer works.
    assert (await api.get(f"/invitations/{code}")).status_code == 404
    again = await api.post(f"/invitations/{code}/accept", headers=auth(owner))
    assert again.status_code == 404

    # Only the hash is stored.
    stored = await db.scalar(select(FarmInvitation).where(FarmInvitation.farm_id == home.id))
    assert (
        stored is not None and stored.code_hash == hash_code(code) and code not in stored.code_hash
    )


async def test_signed_in_veterinarian_joins_a_second_farm(
    api: AsyncClient, db: AsyncSession, farms: tuple[Farm, Farm], make_user: MakeUser
) -> None:
    home, other = farms
    # One cow on each farm, so that both herds have something to show.
    for farm, ear_tag in ((home, "INV-HOME-1"), (other, "INV-OTHER-1")):
        db.add(Animal(farm_id=farm.id, ear_tag=ear_tag, species="COW", status="ACTIVE"))
    await db.commit()
    vet = await make_user("VETERINARIAN", home)
    other_owner = await make_user("FARM_OWNER", other)
    code = await invite(api, other, other_owner)

    accepted = await api.post(f"/invitations/{code}/accept", headers=auth(vet))
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["tokens"] is None

    mine = await api.get("/me/farms", headers=auth(vet))
    assert mine.status_code == 200
    assert {(farm["name"], farm["role_name"]) for farm in mine.json()} == {
        (home.name, "VETERINARIAN"),
        (other.name, "VETERINARIAN"),
    }

    # Both farms' animals are now visible to this veterinarian.
    animals = await api.get("/animals", headers=auth(vet))
    assert {animal["farm_id"] for animal in animals.json()} >= {str(home.id), str(other.id)}


async def test_my_farms_are_sorted_by_critical_alerts(
    api: AsyncClient, db: AsyncSession, farms: tuple[Farm, Farm], make_user: MakeUser
) -> None:
    home, other = farms
    vet = await make_user("VETERINARIAN", home)
    db.add(UserFarmPermission(user_id=vet.id, farm_id=other.id, role_name="VETERINARIAN"))
    now = datetime.now(timezone.utc)
    for severity in ("CRITICAL", "CRITICAL", "WARNING"):
        db.add(
            Alert(
                farm_id=other.id,
                alert_type="TEST",
                severity=severity,
                title="Test",
                occurred_at=now,
            )
        )
    db.add(
        Alert(
            farm_id=other.id,
            alert_type="TEST",
            severity="CRITICAL",
            status="RESOLVED",
            title="Old",
            occurred_at=now,
        )
    )
    await db.commit()

    farms_seen = (await api.get("/me/farms", headers=auth(vet))).json()
    assert farms_seen[0]["name"] == other.name
    assert farms_seen[0]["critical_alerts"] == 2
    assert farms_seen[0]["open_alerts"] >= 3


async def test_who_may_invite(
    api: AsyncClient, farms: tuple[Farm, Farm], make_user: MakeUser
) -> None:
    home, other = farms
    manager = await make_user("FARM_MANAGER", home)
    vet = await make_user("VETERINARIAN", home)
    owner = await make_user("FARM_OWNER", home)
    admin = await make_user(superuser=True)
    body = {"role_name": "FARM_WORKER"}

    for user in (manager, vet):
        response = await api.post(f"/farms/{home.id}/invitations", json=body, headers=auth(user))
        assert response.status_code == 403
    # An owner never invites into another farm, nor another owner.
    response = await api.post(f"/farms/{other.id}/invitations", json=body, headers=auth(owner))
    assert response.status_code == 403
    response = await api.post(
        f"/farms/{home.id}/invitations", json={"role_name": "FARM_OWNER"}, headers=auth(owner)
    )
    assert response.status_code == 403
    # The system administrator may.
    await invite(api, home, admin, "FARM_OWNER")


async def test_invalid_expired_and_incomplete_acceptances(
    api: AsyncClient, db: AsyncSession, farms: tuple[Farm, Farm], make_user: MakeUser
) -> None:
    home, _ = farms
    owner = await make_user("FARM_OWNER", home)
    existing = await make_user(email="already@test.farmpulse")

    assert (await api.get("/invitations/AAAA-BBBB-CCCC")).status_code == 404

    code = await invite(api, home, owner)
    # Not signed in and no account details.
    assert (await api.post(f"/invitations/{code}/accept")).status_code == 422
    # Email already used: sign in first.
    conflict = await api.post(
        f"/invitations/{code}/accept",
        json={"full_name": "X Y", "email": existing.email, "password": "Password123!"},
    )
    assert conflict.status_code == 409
    # Already a member of this farm.
    assert (await api.post(f"/invitations/{code}/accept", headers=auth(owner))).status_code == 409

    stored = await db.scalar(select(FarmInvitation).where(FarmInvitation.farm_id == home.id))
    assert stored is not None
    stored.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    await db.commit()
    assert (await api.get(f"/invitations/{code}")).status_code == 404
