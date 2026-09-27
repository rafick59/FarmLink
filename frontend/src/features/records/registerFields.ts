import { fr } from "../../i18n/fr";
import {
  CMT_SCORES,
  LIMBS,
  QUARTERS,
  SCREENING_RESULTS,
  type HealthRecord,
  type RegisterName,
} from "../../types/healthRecords";

/** Restricted to the keys that really exist, so a typo fails at compilation. */
type FieldLabel = keyof typeof fr.medical.fields;

/** One input of a register form. `label` is a key under `medical.fields`. */
export type FieldSpec = {
  name: string;
  label: FieldLabel;
  type: "text" | "date" | "datetime" | "number" | "select" | "boolean";
  required?: boolean;
  options?: readonly string[];
  /** Enum group used to translate the options. */
  group?: "screeningResult" | "quarter" | "limb";
  step?: string;
  min?: number;
  max?: number;
};

const NOTES: FieldSpec = { name: "notes", label: "notes", type: "text" };

export const REGISTER_FIELDS: Record<RegisterName, FieldSpec[]> = {
  vaccinations: [
    { name: "administered_on", label: "administeredOn", type: "date", required: true },
    { name: "vaccine", label: "vaccine", type: "text", required: true },
    { name: "disease", label: "disease", type: "text" },
    { name: "batch_number", label: "batchNumber", type: "text" },
    { name: "dose", label: "dose", type: "text" },
    { name: "booster_due_on", label: "boosterDueOn", type: "date" },
    NOTES,
  ],
  dewormings: [
    { name: "administered_on", label: "administeredOn", type: "date", required: true },
    { name: "product", label: "product", type: "text", required: true },
    { name: "dose", label: "dose", type: "text" },
    { name: "next_due_on", label: "nextDueOn", type: "date" },
    NOTES,
  ],
  screenings: [
    { name: "tested_on", label: "testedOn", type: "date", required: true },
    { name: "disease", label: "disease", type: "text", required: true },
    { name: "sample_type", label: "sampleType", type: "text" },
    {
      name: "result",
      label: "result",
      type: "select",
      options: SCREENING_RESULTS,
      group: "screeningResult",
      required: true,
    },
    { name: "laboratory", label: "laboratory", type: "text" },
    NOTES,
  ],
  "clinical-exams": [
    { name: "examined_at", label: "examinedAt", type: "datetime" },
    { name: "temperature_c", label: "temperature", type: "number", step: "0.1", min: 34, max: 44 },
    { name: "heart_rate_bpm", label: "heartRate", type: "number", min: 20, max: 250 },
    { name: "respiratory_rate", label: "respiratoryRate", type: "number", min: 5, max: 150 },
    { name: "weight_kg", label: "weightKg", type: "number", step: "0.1", min: 0, max: 2000 },
    {
      name: "body_condition_score",
      label: "bodyCondition",
      type: "number",
      step: "0.25",
      min: 1,
      max: 5,
    },
    NOTES,
  ],
  mastitis: [
    { name: "detected_on", label: "detectedOn", type: "date", required: true },
    {
      name: "quarter",
      label: "quarter",
      type: "select",
      options: QUARTERS,
      group: "quarter",
      required: true,
    },
    { name: "cmt_score", label: "cmtScore", type: "select", options: CMT_SCORES },
    { name: "germ", label: "germ", type: "text" },
    { name: "clinical", label: "clinical", type: "boolean" },
    NOTES,
  ],
  lameness: [
    { name: "observed_on", label: "observedOn", type: "date", required: true },
    {
      name: "limb",
      label: "limb",
      type: "select",
      options: LIMBS,
      group: "limb",
      required: true,
    },
    { name: "lesion", label: "lesion", type: "text" },
    { name: "trimmed", label: "trimmed", type: "boolean" },
    { name: "score", label: "score", type: "number", min: 1, max: 5, required: true },
    NOTES,
  ],
};

/** The date each register is sorted and displayed by. */
export const REGISTER_DATE: Record<RegisterName, string> = {
  vaccinations: "administered_on",
  dewormings: "administered_on",
  screenings: "tested_on",
  "clinical-exams": "examined_at",
  mastitis: "detected_on",
  lameness: "observed_on",
};

/** The headline of an entry in the list. */
export function registerSummary(register: RegisterName, record: HealthRecord): string {
  const value = record as unknown as Record<string, unknown>;
  const pick = (...keys: string[]) =>
    keys.map((key) => value[key]).find((item) => item != null && item !== "");
  switch (register) {
    case "vaccinations":
      return String(pick("vaccine") ?? "—");
    case "dewormings":
      return String(pick("product") ?? "—");
    case "screenings":
      return String(pick("disease") ?? "—");
    case "clinical-exams":
      return [value.temperature_c && `${value.temperature_c} °C`, value.weight_kg && `${value.weight_kg} kg`]
        .filter(Boolean)
        .join(" · ") || "—";
    case "mastitis":
      return String(pick("germ") ?? "—");
    case "lameness":
      return String(pick("lesion") ?? "—");
  }
}

/** Drop what the server treats as « not given », so an optional field stays empty. */
export function cleanPayload(
  fields: FieldSpec[],
  draft: Record<string, string | boolean>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const raw = draft[field.name];
    if (field.type === "boolean") {
      payload[field.name] = Boolean(raw);
      continue;
    }
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) {
      if (field.required) payload[field.name] = text;
      continue;
    }
    payload[field.name] = field.type === "number" ? Number(text) : text;
  }
  return payload;
}
