/** Up to two letters of a person's name, shown when the account has no photo. */
export const initials = (name: string | undefined) =>
  (name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
