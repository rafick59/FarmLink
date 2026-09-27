import type { VetActType } from "../../api/vetActsApi";
import type { DocumentType, DocumentUpload } from "../../types/documents";

export const ACT_TYPES: VetActType[] = ["VACCINATION", "DEWORMING", "TREATMENT", "DIAGNOSIS", "SCREENING", "VISIT"];

/** What the veterinarian typed; every field is text until sent. */
export type ActFields = Record<string, string>;

export const EMPTY_FIELDS: ActFields = {
  vaccine: "",
  disease: "",
  dose: "",
  batch_number: "",
  booster_due_on: "",
  product: "",
  next_due_on: "",
  route: "INTRAMUSCULAR",
  end_date: "",
  milk_withdrawal_days: "0",
  meat_withdrawal_days: "0",
  diagnosis: "MASTITIS",
  other_label: "",
  severity: "MILD",
  sample_type: "",
  result: "PENDING",
  laboratory: "",
  reason: "",
  notes: "",
};

/** Only a visit can be planned for a day still to come. */
export function typesForDay(day: string, today: string): VetActType[] {
  return day > today ? ["VISIT"] : ACT_TYPES;
}

export function needsAnimals(type: VetActType): boolean {
  return type !== "VISIT";
}

const text = (value: string) => value.trim();
const optional = (value: string) => (value.trim() ? value.trim() : null);

/** The farm (Tunisia, UTC+1 all year) day at a given moment: now today, noon another day. */
export function momentOf(day: string, today: string, now = new Date()): string {
  return day === today ? now.toISOString() : `${day}T12:00:00+01:00`;
}

/** Why the form cannot be sent yet (translation key), or null when it is complete. */
export function missingField(type: VetActType, fields: ActFields, animalCount: number, day: string): string | null {
  if (needsAnimals(type) && animalCount === 0) return "vetAct.missing.animals";
  const need = (key: string) => text(fields[key] ?? "").length >= 2;
  switch (type) {
    case "VACCINATION":
      if (!need("vaccine")) return "vetAct.missing.vaccine";
      if (fields.booster_due_on && fields.booster_due_on <= day) return "vetAct.missing.boosterAfter";
      return null;
    case "DEWORMING":
      if (!need("product")) return "vetAct.missing.product";
      if (fields.next_due_on && fields.next_due_on <= day) return "vetAct.missing.nextAfter";
      return null;
    case "TREATMENT":
      if (!need("product")) return "vetAct.missing.product";
      if (!text(fields.dose)) return "vetAct.missing.dose";
      if (!fields.end_date || fields.end_date < day) return "vetAct.missing.endDate";
      return null;
    case "DIAGNOSIS":
      return fields.diagnosis === "OTHER" && !need("other_label") ? "vetAct.missing.otherLabel" : null;
    case "SCREENING":
      return need("disease") ? null : "vetAct.missing.disease";
    case "VISIT":
      return need("reason") ? null : "vetAct.missing.reason";
  }
}

/** Body of the request that records the act for one animal (or the visit). */
export function actPayload(type: VetActType, fields: ActFields, day: string, today: string, animalIds: string[] = []): object {
  const notes = optional(fields.notes);
  switch (type) {
    case "VACCINATION":
      return {
        administered_on: day,
        vaccine: text(fields.vaccine),
        disease: optional(fields.disease),
        dose: optional(fields.dose),
        batch_number: optional(fields.batch_number),
        booster_due_on: fields.booster_due_on || null,
        notes,
      };
    case "DEWORMING":
      return { administered_on: day, product: text(fields.product), dose: optional(fields.dose), next_due_on: fields.next_due_on || null, notes };
    case "TREATMENT":
      return {
        product: text(fields.product),
        route: fields.route,
        dose: text(fields.dose),
        start_date: day,
        end_date: fields.end_date,
        milk_withdrawal_days: Number(fields.milk_withdrawal_days || 0),
        meat_withdrawal_days: Number(fields.meat_withdrawal_days || 0),
        notes,
      };
    case "DIAGNOSIS":
      return {
        diagnosis: fields.diagnosis,
        other_label: fields.diagnosis === "OTHER" ? text(fields.other_label) : null,
        severity: fields.severity,
        notes,
        diagnosed_at: momentOf(day, today),
      };
    case "SCREENING":
      return {
        tested_on: day,
        disease: text(fields.disease),
        sample_type: optional(fields.sample_type),
        result: fields.result,
        laboratory: optional(fields.laboratory),
        notes,
      };
    case "VISIT":
      return { planned_for: momentOf(day, today), reason: text(fields.reason), notes, animal_ids: animalIds };
  }
}

/** The document column that ties a file to this act. */
export const DOCUMENT_LINK: Record<VetActType, keyof DocumentUpload> = {
  VACCINATION: "vaccination_id",
  DEWORMING: "deworming_id",
  TREATMENT: "treatment_id",
  DIAGNOSIS: "diagnosis_id",
  SCREENING: "screening_id",
  VISIT: "visit_id",
};

/** Screening results are not sent as LAB_RESULT: that one already has its own notice. */
export const DOCUMENT_TYPE: Record<VetActType, DocumentType> = {
  VACCINATION: "PHOTO",
  DEWORMING: "PHOTO",
  TREATMENT: "PRESCRIPTION",
  DIAGNOSIS: "REPORT",
  SCREENING: "REPORT",
  VISIT: "REPORT",
};

/** Main word of the act, used in the document title (« Vaccin — Bovilis BVD »). */
export function actSubject(type: VetActType, fields: ActFields): string {
  switch (type) {
    case "VACCINATION":
      return text(fields.vaccine);
    case "DEWORMING":
    case "TREATMENT":
      return text(fields.product);
    case "DIAGNOSIS":
      return fields.diagnosis === "OTHER" ? text(fields.other_label) : fields.diagnosis;
    case "SCREENING":
      return text(fields.disease);
    case "VISIT":
      return text(fields.reason);
  }
}
