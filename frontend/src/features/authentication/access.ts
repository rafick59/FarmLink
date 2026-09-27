import type { User } from "../../types/auth";

/** Pages a veterinarian-only account uses; every other address leads back to the register. */
export const VETERINARIAN_PATHS = ["/records", "/animals", "/acts", "/alerts", "/calendar", "/profile"] as const;
/** Inside the allowed sections, what a veterinarian never does (the server refuses it too). */
const VETERINARIAN_EXCLUDED = ["/animals/births", "/records/animals/new"];

function roleNames(user: User | null | undefined): string[] {
  return user?.roles.map((role) => role.name) ?? [];
}

export function isAdministrator(user: User | null | undefined): boolean {
  return Boolean(user?.is_superuser || roleNames(user).includes("SYSTEM_ADMIN"));
}

/**
 * An account whose only role is veterinarian: it gets the veterinarian's reduced menu.
 * Someone who is also owner, manager or worker somewhere keeps the full application.
 */
export function isVeterinarianOnly(user: User | null | undefined): boolean {
  const names = roleNames(user);
  return !isAdministrator(user) && names.length > 0 && names.every((name) => name === "VETERINARIAN");
}

/** Read-only accounts consult documents but never add any. */
export function isReadOnly(user: User | null | undefined): boolean {
  const names = roleNames(user);
  return !isAdministrator(user) && names.length > 0 && names.every((name) => name === "READ_ONLY");
}

/** The acts page: the veterinarian, and those who follow the herd's health. */
export function seesActs(user: User | null | undefined): boolean {
  return isAdministrator(user) || roleNames(user).some((name) => ["VETERINARIAN", "FARM_OWNER", "FARM_MANAGER"].includes(name));
}

export function homePath(user: User | null | undefined): string {
  return isVeterinarianOnly(user) ? "/records" : "/dashboard";
}

export function canVisit(user: User | null | undefined, pathname: string): boolean {
  if (!isVeterinarianOnly(user)) return true;
  if (VETERINARIAN_EXCLUDED.some((path) => pathname.startsWith(path))) return false;
  return VETERINARIAN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
