import { useTranslation } from "react-i18next";

import type { RecordEntry } from "../../api/animalRecordApi";
import { useFormatters } from "../../i18n/format";

export type Fact = { label: string; value: string };

/** Sections of the animal's register. */
export const HEALTH_TYPES = [
  "DIAGNOSIS",
  "TREATMENT",
  "VACCINATION",
  "DEWORMING",
  "SCREENING",
  "CLINICAL_EXAM",
  "MASTITIS",
  "LAMENESS",
  "VET_VISIT",
  "WATCH",
  "OBSERVATION",
  "ALERT",
];
export const PRODUCTION_TYPES = ["WEIGHT", "REPRODUCTION", "MOVEMENT"];

/** The details shown for each entry, in this order; other keys (ids, dates of writing) stay hidden. */
const FIELDS = [
  "vaccine",
  "product",
  "disease",
  "diagnosis",
  "other_label",
  "severity",
  "result",
  "dose",
  "route",
  "batch_number",
  "sample_type",
  "laboratory",
  "start_date",
  "end_date",
  "milk_withdrawal_days",
  "meat_withdrawal_days",
  "milk_free_on",
  "meat_free_on",
  "booster_due_on",
  "next_due_on",
  "temperature_c",
  "weight_kg",
  "quarter",
  "cmt_score",
  "limb",
  "score",
  "event_type",
  "outcome",
  "movement_type",
  "cause",
  "reason",
  "until",
  "alert_type",
  "status",
  "record_type",
  "details",
  "notes",
];

/** Values that are codes, and the translation group that names them. */
const CODES: Record<string, string> = {
  diagnosis: "calendar.diagnosis",
  severity: "vetAct.severity",
  route: "vetAct.routes",
  result: "vetAct.results",
  event_type: "enums.reproductionEvent",
  movement_type: "enums.movementType",
  alert_type: "enums.alertType",
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MOMENT = /^\d{4}-\d{2}-\d{2}T/;

/** Every useful detail of a register entry, labelled in the reader's language. */
export function useRecordFacts() {
  const { t } = useTranslation();
  const { formatDate, formatDateTime } = useFormatters();
  const tx = t as unknown as (key: string, options?: object) => string;
  const show = (key: string, value: unknown): string => {
    if (value === null || value === undefined || value === "") return "";
    if (typeof value === "boolean") return value ? tx("recordFields.yes") : tx("recordFields.no");
    if (typeof value === "object") return "";
    const text = String(value);
    if (CODES[key]) return tx(`${CODES[key]}.${text}`, { defaultValue: text });
    if (key === "weight_kg") return tx("common.kilograms", { value: text });
    if (key === "temperature_c") return `${text} °C`;
    if (DAY.test(text)) return formatDate(text);
    if (MOMENT.test(text)) return formatDateTime(text);
    return text;
  };
  return (entry: RecordEntry): Fact[] =>
    FIELDS.map((key) => ({ key, value: show(key, entry.data[key]) }))
      .filter((fact) => fact.value)
      // A diagnosis named « other » shows its own name only.
      .filter((fact) => !(fact.key === "diagnosis" && entry.data.diagnosis === "OTHER" && entry.data.other_label))
      .map((fact) => ({ label: tx(`recordFields.${fact.key}`), value: fact.value }));
}

/** Text searched in an entry: its type, its details, its author. */
export function entryText(entry: RecordEntry, title: string, facts: Fact[]): unknown[] {
  return [title, entry.author_name, ...facts.map((fact) => fact.value), ...entry.documents.map((document) => document.title)];
}
