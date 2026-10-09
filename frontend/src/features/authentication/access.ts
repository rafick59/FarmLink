import type { User } from "../../types/auth";

/** Pages a veterinarian-only account uses; every other address leads back to the herd. */
export const VETERINARIAN_PATHS = ["/animals", "/records", "/acts", "/alerts", "/calendar", "/cameras", "/profile"] as const;
/** Inside the allowed sections, what a veterinarian never does (the server refuses it too). */
const VETERINARIAN_EXCLUDED = ["/animals/births"];

function roleNames(user: User | null | undefined): string[] {
  return user?.roles.map((role) => role.name) ?? [];
}

export function isAdministrator(user: User | null | undefined): boolean {
  return Boolean(user?.is_superuser || roleNames(user).includes("SYSTEM_ADMIN"));
}

/** From the highest to the lowest: the one shown next to the account's photo. */
const MAIN_ROLE_ORDER = ["SYSTEM_ADMIN", "FARM_OWNER", "FARM_MANAGER", "VETERINARIAN", "FARM_WORKER", "READ_ONLY"];

/** The account's highest role (administrator, owner, manager, veterinarian, worker…), or null. */
export function mainRole(user: User | null | undefined): string | null {
  if (isAdministrator(user)) return "SYSTEM_ADMIN";
  const names = roleNames(user);
  return MAIN_ROLE_ORDER.find((name) => names.includes(name)) ?? names[0] ?? null;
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

export function isVeterinarian(user: User | null | undefined): boolean {
  return roleNames(user).includes("VETERINARIAN");
}

/**
 * Who may write a medical conclusion: administrator, farm owner and veterinarian.
 * Mirrors the server, which alone decides; the interface only hides what would be refused.
 */
export function canRecordDiagnoses(user: User | null | undefined): boolean {
  const names = roleNames(user);
  return isAdministrator(user) || names.includes("FARM_OWNER") || names.includes("VETERINARIAN");
}

/** The health registers are open to every member except read-only accounts. */
export function canRecordHealthRegisters(user: User | null | undefined): boolean {
  return Boolean(user) && !isReadOnly(user);
}

/**
 * A veterinarian's entry stays the veterinarian's to change, on the server too;
 * anyone else may still correct their own unverified notes.
 */
export function canEditMedicalEntry(
  user: User | null | undefined,
  entryIsVerified: boolean,
): boolean {
  return entryIsVerified ? isVeterinarian(user) : canRecordDiagnoses(user);
}

/** The acts page: the veterinarian, and those who follow the herd's health. */
export function seesActs(user: User | null | undefined): boolean {
  return isAdministrator(user) || roleNames(user).some((name) => ["VETERINARIAN", "FARM_OWNER", "FARM_MANAGER"].includes(name));
}

/** The « Événements » page (every line passage of the farm): owner and administrator. */
export function seesEvents(user: User | null | undefined): boolean {
  return isAdministrator(user) || roleNames(user).includes("FARM_OWNER");
}

export function homePath(user: User | null | undefined): string {
  return isVeterinarianOnly(user) ? "/records" : "/dashboard";
}

/** An account that is only an employee somewhere: it works with the animals, not the devices. */
export function isWorkerOnly(user: User | null | undefined): boolean {
  const names = roleNames(user);
  return !isAdministrator(user) && names.length > 0 && names.every((name) => name === "FARM_WORKER");
}

/** Collars and gateways stay with the people who install them; the server filters them too. */
export function seesInfrastructure(user: User | null | undefined): boolean {
  return !isWorkerOnly(user);
}

export function canVisit(user: User | null | undefined, pathname: string): boolean {
  if (!seesInfrastructure(user) && pathname.startsWith("/infrastructure")) return false;
  if (!isVeterinarianOnly(user)) return true;
  if (VETERINARIAN_EXCLUDED.some((path) => pathname.startsWith(path))) return false;
  return VETERINARIAN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
