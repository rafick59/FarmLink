/** Couleurs de l’identité visuelle (piste A · Tête & pouls). */
export const brandColors = {
  deepGreen: "#1E4634",
  meadow: "#3E8E5E",
  meadowLight: "#8FCB9F",
  amber: "#E3A13B",
  ivory: "#F7F4EC",
  night: "#14271D",
} as const;

/**
 * One colour per farm role (calendar, activity). Always shown with the role's icon
 * and name, never alone; each one reads on the ivory and dark backgrounds.
 */
export const roleColors = {
  FARM_OWNER: "#1E4634",
  FARM_MANAGER: "#2F7D4F",
  FARM_WORKER: "#9A6412",
  VETERINARIAN: "#1B5E9E",
  READ_ONLY: "#5F6B66",
  SYSTEM_ADMIN: "#6B4E9B",
  UNKNOWN: "#5F6B66",
} as const;
