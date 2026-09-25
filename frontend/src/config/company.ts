/**
 * Coordonnées de la startup affichées sur la page de connexion.
 * Valeurs par défaut ci-dessous, remplaçables dans .env (VITE_COMPANY_…).
 * Une valeur vide masque la ligne correspondante (aucune coordonnée inventée).
 */
const env = import.meta.env;

function value(name: string, fallback = "") {
  const raw = env[name];
  return typeof raw === "string" && raw.trim() ? raw.trim() : fallback;
}

const defaultAddress = "Utique, Bizerte";

export const company = {
  name: value("VITE_COMPANY_NAME", "FarmLink"),
  addressLine: value("VITE_COMPANY_ADDRESS", defaultAddress),
  country: value("VITE_COMPANY_COUNTRY", "Tunisie"),
  phone: value("VITE_COMPANY_PHONE"),
  email: value("VITE_COMPANY_EMAIL"),
  hours: value("VITE_COMPANY_HOURS"),
  mapUrl: value(
    "VITE_COMPANY_MAP_URL",
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${defaultAddress}, Tunisie`)}`,
  ),
};

export const hasCompanyContact = Boolean(company.phone || company.email);
export const hasCompanyLocation = Boolean(company.addressLine);
