import type { TFunction } from "i18next";

// Les indicateurs du tableau de bord arrivent du backend avec des libellés anglais fixes.
// On les traduit ici ; un libellé inconnu est affiché tel quel.
const metricLabels = {
  "Registered farms": "metrics.registeredFarms",
  Animals: "metrics.animals",
  Cattle: "metrics.cattle",
  "Active alerts": "metrics.activeAlerts",
  "Registered devices": "metrics.registeredDevices",
  "LoRa gateways": "metrics.loraGateways",
  "Devices needing attention": "metrics.devicesNeedingAttention",
  "Active users": "metrics.activeUsers",
  "Farm access policies": "metrics.farmAccessPolicies",
  "Available roles": "metrics.availableRoles",
} as const;

const metricDetails = {
  "Across accessible farms": "metrics.acrossFarms",
  "Connected livestock registry": "metrics.livestockRegistry",
  "Needs operational attention": "metrics.needsAttention",
  "Connected to the device registry": "metrics.deviceRegistry",
  "Offline or in maintenance": "metrics.offlineOrMaintenance",
  "Accounts in the database": "metrics.accountsInDatabase",
  "Farm-scoped permissions": "metrics.farmScopedPermissions",
  "Global role definitions": "metrics.globalRoles",
} as const;

// Messages de validation de l'API sur les animaux et leur famille (anglais côté backend).
const apiErrors: Array<[RegExp, string]> = [
  [/mother must be a female/i, "apiErrors.motherFemale"],
  [/father must be a male/i, "apiErrors.fatherMale"],
  [/same species/i, "apiErrors.sameSpecies"],
  [/same farm/i, "apiErrors.sameFarm"],
  [/parent must be born before/i, "apiErrors.bornBefore"],
  [/born after its parents/i, "apiErrors.bornAfterParents"],
  [/born before its offspring/i, "apiErrors.bornBeforeOffspring"],
  [/own ancestor/i, "apiErrors.ownAncestor"],
  [/must be a farm animal/i, "apiErrors.farmMother"],
  [/must stay female/i, "apiErrors.stayFemale"],
  [/must stay male/i, "apiErrors.stayMale"],
  [/species cannot change/i, "apiErrors.speciesLocked"],
  [/already in use|already uses this ear tag/i, "apiErrors.duplicate"],
  [/cannot be in the future/i, "apiErrors.futureBirth"],
];

/** Traduit une erreur de l'API (texte ou liste de validation) ; `fallback` si elle est inconnue. */
export function translateApiError(t: TFunction, error: unknown, fallback: string) {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  const messages = typeof detail === "string"
    ? [detail]
    : Array.isArray(detail)
      ? detail.map((item) => String((item as { msg?: string }).msg ?? ""))
      : [];
  for (const message of messages) {
    const match = apiErrors.find(([pattern]) => pattern.test(message));
    if (match) return (t as unknown as (key: string) => string)(match[1]);
  }
  return fallback;
}

// Alertes : le backend enregistre un titre et un message anglais fixes, avec les
// paramètres (boucle, zone, message) insérés dans le texte ; on les en ressort ici.
const alertTitles = {
  "Animal outside farm boundary": "alertText.boundaryExit",
  "Animal entered a restricted zone": "alertText.restrictedZone",
  "Cross-farm IoT message rejected": "alertText.crossFarm",
  "Tracker battery needs attention": "alertText.lowBattery",
  "Long stillness": "alertText.collarStillness",
  "Shock or fall": "alertText.collarFall",
  Agitation: "alertText.collarAgitation",
  "Repeated lying down": "alertText.collarRepeatedLying",
  "Collar removed or loose": "alertText.collarOff",
} as const;

const alertMessages: Array<[RegExp, string]> = [
  [/^(?<tag>.+) reported a position outside its farm boundary\.$/, "alertText.boundaryExitMessage"],
  [/^(?<tag>.+) entered (?<zone>.+)\.$/, "alertText.restrictedZoneMessage"],
  [
    /^Message (?<id>.+) was rejected because its ESP32 belongs to another farm\.$/,
    "alertText.crossFarmMessage",
  ],
  [/^The demonstration tracker battery is below the preferred threshold\.$/, "alertText.lowBatteryMessage"],
  // The collar's immediate alerts (backend collar_service.anomaly_message).
  [/^(?<tag>.+): no movement for (?<value>\d+) min\.$/, "alertText.collarStillnessMessage"],
  [/^(?<tag>.+): shock of (?<value>[\d.]+) g\.$/, "alertText.collarFallMessage"],
  [/^(?<tag>.+): agitation level (?<value>\d+)\/255\.$/, "alertText.collarAgitationMessage"],
  [/^(?<tag>.+): lay down (?<value>\d+) times in a short time\.$/, "alertText.collarRepeatedLyingMessage"],
  [/^(?<tag>.+): the collar seems removed or badly placed\.$/, "alertText.collarOffMessage"],
];

export function translateAlertTitle(t: TFunction, title: string) {
  const key = alertTitles[title as keyof typeof alertTitles];
  return key ? t(key) : title;
}

export function translateAlertMessage(t: TFunction, message: string | null) {
  if (!message) return "";
  for (const [pattern, key] of alertMessages) {
    const match = pattern.exec(message);
    if (match) return (t as unknown as (key: string, values?: object) => string)(key, match.groups);
  }
  return message;
}

export function translateMetricLabel(t: TFunction, label: string) {
  const key = metricLabels[label as keyof typeof metricLabels];
  return key ? t(key) : label;
}

export function translateMetricDetail(t: TFunction, detail: string) {
  const key = metricDetails[detail as keyof typeof metricDetails];
  if (key) return t(key);
  const active = /^(\d+) active$/.exec(detail);
  if (active) return t("metrics.activeCount", { value: active[1] });
  const online = /^(\d+) currently online$/.exec(detail);
  if (online) return t("metrics.onlineCount", { value: online[1] });
  return detail;
}
