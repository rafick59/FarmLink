from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol

SYSTEM_ADMIN = "SYSTEM_ADMIN"
FARM_OWNER = "FARM_OWNER"
FARM_MANAGER = "FARM_MANAGER"
VETERINARIAN = "VETERINARIAN"
FARM_WORKER = "FARM_WORKER"
READ_ONLY = "READ_ONLY"

# The product's « admin / éleveur / vétérinaire » matrix, in farm roles.
# System administrators pass every check.
FARM_ADMINS = (FARM_OWNER,)
BREEDERS = (FARM_MANAGER, FARM_WORKER)
VETERINARIANS = (VETERINARIAN,)


@dataclass(frozen=True)
class FarmRoleProfile:
    role_name: str
    can_view: bool
    can_manage_farm: bool
    can_manage_users: bool
    can_manage_infrastructure: bool
    can_create_zones: bool
    can_manage_animals: bool
    can_record_animal_data: bool
    can_manage_health: bool


FARM_ROLE_PROFILES = {
    FARM_OWNER: FarmRoleProfile(FARM_OWNER, True, True, True, True, True, True, True, True),
    FARM_MANAGER: FarmRoleProfile(FARM_MANAGER, True, True, True, True, True, True, True, False),
    VETERINARIAN: FarmRoleProfile(
        VETERINARIAN, True, False, False, False, False, False, True, True
    ),
    FARM_WORKER: FarmRoleProfile(FARM_WORKER, True, False, False, False, False, False, True, False),
    READ_ONLY: FarmRoleProfile(READ_ONLY, True, False, False, False, False, False, False, False),
}


class RoleLike(Protocol):
    name: str


class UserLike(Protocol):
    @property
    def is_superuser(self) -> bool: ...

    @property
    def roles(self) -> Sequence[RoleLike]: ...


@dataclass(frozen=True)
class FarmPermissionSnapshot:
    can_view: bool = False
    can_manage_farm: bool = False
    can_manage_users: bool = False
    can_manage_infrastructure: bool = False
    can_create_zones: bool = False
    can_manage_animals: bool = False
    can_record_animal_data: bool = False
    can_manage_health: bool = False


def has_global_role(user: UserLike, role_name: str) -> bool:
    return any(role.name == role_name for role in user.roles)


def has_any_global_role(user: UserLike, role_names: set[str]) -> bool:
    return any(role.name in role_names for role in user.roles)


def is_system_administrator(user: UserLike) -> bool:
    return user.is_superuser or has_global_role(user, SYSTEM_ADMIN)


def farm_role_profile(role_name: str) -> FarmRoleProfile:
    normalized = role_name.strip().upper()
    profile = FARM_ROLE_PROFILES.get(normalized)
    if profile is None:
        raise ValueError("Unsupported farm role")
    return profile


def can_view_farm(user: UserLike, permission: FarmPermissionSnapshot | None) -> bool:
    return is_system_administrator(user) or bool(permission and permission.can_view)


def can_manage_farm_users(user: UserLike, permission: FarmPermissionSnapshot | None) -> bool:
    return is_system_administrator(user) or bool(permission and permission.can_manage_users)


def can_manage_infrastructure(user: UserLike, permission: FarmPermissionSnapshot | None) -> bool:
    return is_system_administrator(user) or bool(
        permission and permission.can_manage_infrastructure
    )


def can_manage_animals(user: UserLike, permission: FarmPermissionSnapshot | None) -> bool:
    return is_system_administrator(user) or bool(permission and permission.can_manage_animals)


def can_record_animal_data(user: UserLike, permission: FarmPermissionSnapshot | None) -> bool:
    return is_system_administrator(user) or bool(permission and permission.can_record_animal_data)


def can_manage_health(user: UserLike, permission: FarmPermissionSnapshot | None) -> bool:
    return is_system_administrator(user) or bool(permission and permission.can_manage_health)


def can_create_zones(user: UserLike, permission: FarmPermissionSnapshot | None) -> bool:
    return is_system_administrator(user) or bool(permission and permission.can_create_zones)


# Roles an account may hold on several farms at once (an owner buys farms, a veterinarian
# serves several); every other role works on one farm only.
MULTI_FARM_ROLES = frozenset({FARM_OWNER, VETERINARIAN})


def can_create_farm_member(actor_role: str, target_role: str) -> bool:
    """The owner manages every role of the farm but owner (only an administrator names one)."""
    if actor_role == FARM_OWNER:
        return target_role in {FARM_MANAGER, FARM_WORKER, VETERINARIAN, READ_ONLY}
    return actor_role == FARM_MANAGER and target_role == FARM_WORKER


def can_invite_farm_member(actor_role: str, target_role: str) -> bool:
    """Farm owners invite every role except another owner (system administrators: any)."""
    return actor_role == FARM_OWNER and target_role in {
        FARM_MANAGER,
        FARM_WORKER,
        VETERINARIAN,
        READ_ONLY,
    }


# Who gives work to whom: the owner to the manager or a worker, the manager to a worker.
# (System administrators may give a task to any member.)
TASK_ASSIGNMENTS = {
    FARM_OWNER: {FARM_MANAGER, FARM_WORKER},
    FARM_MANAGER: {FARM_WORKER},
}


def can_assign_task(actor_role: str, target_role: str) -> bool:
    return target_role in TASK_ASSIGNMENTS.get(actor_role, set())


def apply_role_profile(member: object, profile: FarmRoleProfile) -> None:
    """Copy a role's capabilities onto a farm membership."""
    for field in FarmRoleProfile.__dataclass_fields__:
        setattr(member, field, getattr(profile, field))


def can_update_farm_member(actor_role: str, target_role: str) -> bool:
    # A veterinarian's identity stays theirs: the account also serves other farms.
    return actor_role == FARM_OWNER and target_role in {FARM_MANAGER, FARM_WORKER, READ_ONLY}


def can_remove_farm_member(actor_role: str, target_role: str) -> bool:
    """Remove from the farm or deactivate there: the owner, for every other member.

    The owner never edits a veterinarian's identity (that account also serves other
    farms), but may remove or deactivate the veterinarian on their own farm.
    """
    return actor_role == FARM_OWNER and target_role in {
        FARM_MANAGER,
        FARM_WORKER,
        VETERINARIAN,
        READ_ONLY,
    }


def can_change_farm_member_password(
    actor_role: str,
    target_role: str,
    *,
    changing_own_password: bool,
) -> bool:
    if changing_own_password:
        return actor_role in {FARM_OWNER, FARM_MANAGER}
    if actor_role == FARM_OWNER:
        return target_role in {FARM_MANAGER, FARM_WORKER}
    return actor_role == FARM_MANAGER and target_role == FARM_WORKER
