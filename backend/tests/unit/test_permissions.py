from __future__ import annotations

from dataclasses import dataclass

from app.core.permissions import (
    FARM_MANAGER,
    FARM_OWNER,
    FARM_WORKER,
    READ_ONLY,
    SYSTEM_ADMIN,
    VETERINARIAN,
    FarmPermissionSnapshot,
    can_change_farm_member_password,
    can_create_farm_member,
    can_create_zones,
    can_manage_infrastructure,
    can_remove_farm_member,
    can_update_farm_member,
    can_view_farm,
    farm_role_profile,
)


@dataclass
class RoleStub:
    name: str


@dataclass
class UserStub:
    is_superuser: bool
    roles: list[RoleStub]


def test_system_admin_can_create_zones_without_farm_permission() -> None:
    user = UserStub(is_superuser=False, roles=[RoleStub(SYSTEM_ADMIN)])

    assert can_create_zones(user, None)


def test_view_requires_farm_permission_for_regular_user() -> None:
    user = UserStub(is_superuser=False, roles=[])

    assert not can_view_farm(user, None)
    assert can_view_farm(user, FarmPermissionSnapshot(can_view=True))


def test_infrastructure_management_is_separate_from_view_access() -> None:
    user = UserStub(is_superuser=False, roles=[])
    permission = FarmPermissionSnapshot(can_view=True, can_manage_infrastructure=False)

    assert can_view_farm(user, permission)
    assert not can_manage_infrastructure(user, permission)


def test_farm_role_capabilities_follow_the_operational_rules() -> None:
    owner = farm_role_profile(FARM_OWNER)
    manager = farm_role_profile(FARM_MANAGER)
    veterinarian = farm_role_profile(VETERINARIAN)
    employee = farm_role_profile(FARM_WORKER)

    assert owner.can_manage_users and owner.can_manage_health
    assert manager.can_manage_users and manager.can_record_animal_data
    assert not manager.can_manage_health
    assert veterinarian.can_manage_health and not veterinarian.can_manage_users
    assert employee.can_record_animal_data and not employee.can_manage_users


def test_owner_can_create_update_and_remove_managers_or_employees() -> None:
    for role_name in (FARM_MANAGER, FARM_WORKER):
        assert can_create_farm_member(FARM_OWNER, role_name)
        assert can_update_farm_member(FARM_OWNER, role_name)
        assert can_remove_farm_member(FARM_OWNER, role_name)

    assert not can_update_farm_member(FARM_OWNER, FARM_OWNER)


def test_owner_also_adds_veterinarians_and_read_only_but_never_an_owner() -> None:
    for role_name in (VETERINARIAN, READ_ONLY):
        assert can_create_farm_member(FARM_OWNER, role_name)
        assert can_remove_farm_member(FARM_OWNER, role_name)
    assert can_update_farm_member(FARM_OWNER, READ_ONLY)
    # A veterinarian's identity stays theirs (the account serves other farms too).
    assert not can_update_farm_member(FARM_OWNER, VETERINARIAN)
    assert not can_create_farm_member(FARM_OWNER, FARM_OWNER)


def test_manager_can_create_employees_and_manage_allowed_passwords() -> None:
    assert can_create_farm_member(FARM_MANAGER, FARM_WORKER)
    assert not can_create_farm_member(FARM_MANAGER, FARM_MANAGER)
    assert not can_update_farm_member(FARM_MANAGER, FARM_WORKER)
    assert not can_remove_farm_member(FARM_MANAGER, FARM_WORKER)
    assert can_change_farm_member_password(FARM_MANAGER, FARM_MANAGER, changing_own_password=True)
    assert can_change_farm_member_password(FARM_MANAGER, FARM_WORKER, changing_own_password=False)
    assert not can_change_farm_member_password(
        FARM_MANAGER, FARM_MANAGER, changing_own_password=False
    )
