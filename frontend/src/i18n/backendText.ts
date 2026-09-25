import type { TFunction } from "i18next";

// Les indicateurs du tableau de bord arrivent du backend avec des libellés anglais fixes.
// On les traduit ici ; un libellé inconnu est affiché tel quel.
const metricLabels = {
  "Registered farms": "metrics.registeredFarms",
  Animals: "metrics.animals",
  Cattle: "metrics.cattle",
  Sheep: "metrics.sheep",
  Goats: "metrics.goats",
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
