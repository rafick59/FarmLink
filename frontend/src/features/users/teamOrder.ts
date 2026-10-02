/** The order of a farm's team: owner first, then manager, veterinarian, worker, read-only. */
export const ROLE_ORDER = ["FARM_OWNER", "FARM_MANAGER", "VETERINARIAN", "FARM_WORKER", "READ_ONLY"];

const roleRank = (role: string) => {
  const rank = ROLE_ORDER.indexOf(role);
  return rank === -1 ? ROLE_ORDER.length : rank;
};

/** Lower case, no accents: « Hédi » is found by « hedi ». */
export const searchable = (value: string | null | undefined) =>
  (value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Sort a team by role (owner first) then by name. */
export function byRoleThenName<T>(items: T[], role: (item: T) => string, name: (item: T) => string): T[] {
  return [...items].sort((a, b) => roleRank(role(a)) - roleRank(role(b)) || name(a).localeCompare(name(b)));
}
