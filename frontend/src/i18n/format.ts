import { useTranslation } from "react-i18next";

import { fr } from "./fr";

const timeZone = "Africa/Tunis";
const locales: Record<string, string> = { fr: "fr-FR", ar: "ar-TN" };

type EnumGroup = keyof typeof fr.enums;
type AgeUnit = "years" | "months" | "days";
type PluralForm = Intl.LDMLPluralRule;

function humanize(value: string) {
  return value.replace(/_/g, " ").toLowerCase().replace(/^./, (character) => character.toUpperCase());
}

/** Date du jour à la ferme (Africa/Tunis), au format AAAA-MM-JJ. */
export function todayIsoDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function parseIsoDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return { year, month, day };
}

/** Âge exact entre une date de naissance et aujourd'hui, en années, mois et jours. */
export function ageParts(birthDate: string, today = todayIsoDate()) {
  const birth = parseIsoDate(birthDate);
  const now = parseIsoDate(today);
  let totalMonths = (now.year - birth.year) * 12 + (now.month - birth.month);
  if (now.day < birth.day) totalMonths -= 1;
  if (totalMonths < 0) return { years: 0, months: 0, days: 0 };
  // Date « naissance + N mois », ramenée au dernier jour du mois si besoin (31/01 + 1 mois = 28/02).
  const anchorMonthIndex = birth.month - 1 + totalMonths;
  const daysInAnchorMonth = new Date(Date.UTC(birth.year, anchorMonthIndex + 1, 0)).getUTCDate();
  const anchor = Date.UTC(birth.year, anchorMonthIndex, Math.min(birth.day, daysInAnchorMonth));
  const days = Math.round((Date.UTC(now.year, now.month - 1, now.day) - anchor) / 86_400_000);
  return { years: Math.floor(totalMonths / 12), months: totalMonths % 12, days };
}

/** Formats partagés : dates jj/mm au fuseau Africa/Tunis, 24 h, chiffres 0-9 dans les deux langues. */
export function useFormatters() {
  const { t, i18n } = useTranslation();
  const locale = locales[i18n.language] ?? locales.fr;
  const translate = t as unknown as (key: string, options?: Record<string, unknown>) => string;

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

  /** Heure seule, avec les secondes (passages devant une caméra), au fuseau de la ferme. */
  const formatTime = (value: string | Date) =>
    new Intl.DateTimeFormat(locale, {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      numberingSystem: "latn",
    }).format(typeof value === "string" ? new Date(value) : value);

  /** Graduations des courbes : « 14:30 » sur 24 h, « 03/10 14h » sur 7 jours (fuseau de la ferme). */
  const formatAxisTime = (value: Date, withDay: boolean) =>
    new Intl.DateTimeFormat(locale, {
      timeZone,
      day: withDay ? "2-digit" : undefined,
      month: withDay ? "2-digit" : undefined,
      hour: "2-digit",
      minute: withDay ? undefined : "2-digit",
      hourCycle: "h23",
      numberingSystem: "latn",
    }).format(value);

  /** Date seule (ex. date de naissance « 2024-03-12 ») affichée jj/mm/aaaa, sans décalage de fuseau. */
  const formatDate = (isoDate: string) => {
    const { year, month, day } = parseIsoDate(isoDate);
    return new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      numberingSystem: "latn",
    }).format(new Date(Date.UTC(year, month - 1, day)));
  };

  const plural = new Intl.PluralRules(i18n.language);
  const unit = (name: AgeUnit, count: number) =>
    translate(`common.age.${name}.${plural.select(count) as PluralForm}`, { value: count });

  /** Âge calculé depuis la date de naissance : « 2 ans et 3 mois », « 5 mois », « 12 jours ». */
  const formatAge = (birthDate: string) => {
    const { years, months, days } = ageParts(birthDate);
    if (years > 0 && months > 0) {
      return translate("common.age.yearsAndMonths", { years: unit("years", years), months: unit("months", months) });
    }
    if (years > 0) return unit("years", years);
    if (months > 0) return unit("months", months);
    if (days === 0) return translate("common.age.newborn");
    return unit("days", days);
  };

  /** Traduit une valeur d'énumération venant de l'API ; une valeur inconnue reste lisible. */
  const enumLabel = (group: EnumGroup, value: string) =>
    translate(`enums.${group}.${value}`, { defaultValue: humanize(value) });

  /** Race : libellé traduit pour un code de la liste, nom saisi tel quel sinon. */
  const breedLabel = (breed: string) => translate(`enums.breed.${breed}`, { defaultValue: breed });

  return { formatDateTime, formatTime, formatAxisTime, formatDate, formatAge, todayIsoDate, enumLabel, breedLabel };
}
