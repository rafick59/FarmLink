import { useTranslation } from "react-i18next";

import { fr } from "./fr";

const timeZone = "Africa/Tunis";
const locales: Record<string, string> = { fr: "fr-FR", ar: "ar-TN" };

type EnumGroup = keyof typeof fr.enums;

function humanize(value: string) {
  return value.replace(/_/g, " ").toLowerCase().replace(/^./, (character) => character.toUpperCase());
}

/** Formats partagés : dates jj/mm au fuseau Africa/Tunis, 24 h, chiffres 0-9 dans les deux langues. */
export function useFormatters() {
  const { t, i18n } = useTranslation();
  const locale = locales[i18n.language] ?? locales.fr;

  const formatDateTime = (value: string | Date) => {
    const date = typeof value === "string" ? new Date(value) : value;
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      day: "2-digit",
      month: "2-digit",
      year: sameYear ? undefined : "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      numberingSystem: "latn",
    }).format(date);
  };

  /** Traduit une valeur d'énumération venant de l'API ; une valeur inconnue reste lisible. */
  const enumLabel = (group: EnumGroup, value: string) => {
    const translate = t as unknown as (key: string, options: { defaultValue: string }) => string;
    return translate(`enums.${group}.${value}`, { defaultValue: humanize(value) });
  };

  return { formatDateTime, enumLabel };
}
