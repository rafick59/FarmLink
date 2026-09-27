export const DIAGNOSIS_CODES = [
  "MASTITIS",
  "LAMENESS",
  "KETOSIS",
  "MILK_FEVER",
  "METRITIS",
  "PNEUMONIA",
  "DIGESTIVE_DISORDER",
  "HEAT",
  "OTHER",
  "FALSE_ALARM",
] as const;
export type DiagnosisCode = (typeof DIAGNOSIS_CODES)[number];

export const DIAGNOSIS_SEVERITIES = ["MILD", "MODERATE", "SEVERE"] as const;
export type DiagnosisSeverity = (typeof DIAGNOSIS_SEVERITIES)[number];

export const TREATMENT_ROUTES = [
  "ORAL",
  "INTRAMUSCULAR",
  "INTRAVENOUS",
  "SUBCUTANEOUS",
  "INTRAMAMMARY",
  "INTRAUTERINE",
  "TOPICAL",
  "OTHER",
] as const;
export type TreatmentRoute = (typeof TREATMENT_ROUTES)[number];

export type Diagnosis = {
  id: string;
  farm_id: string;
  animal_id: string;
  alert_id: string | null;
  vet_id: string | null;
  recorded_by: string | null;
  diagnosed_at: string;
  diagnosis: string;
  other_label: string | null;
  severity: string;
  /** False when the owner or an administrator noted it, until a veterinarian confirms. */
  verified_by_vet: boolean;
  notes: string | null;
};

export type DiagnosisPayload = {
  diagnosis: DiagnosisCode;
  severity: DiagnosisSeverity;
  other_label?: string | null;
  notes?: string | null;
  diagnosed_at?: string | null;
};

export type Treatment = {
  id: string;
  farm_id: string;
  animal_id: string;
  diagnosis_id: string | null;
  vet_id: string | null;
  recorded_by: string | null;
  product: string;
  route: string;
  dose: string;
  start_date: string;
  end_date: string;
  milk_withdrawal_days: number;
  meat_withdrawal_days: number;
  milk_free_on: string;
  meat_free_on: string;
  verified_by_vet: boolean;
  notes: string | null;
};

export type TreatmentPayload = {
  product: string;
  route: TreatmentRoute;
  dose: string;
  start_date: string;
  end_date: string;
  milk_withdrawal_days: number;
  meat_withdrawal_days: number;
  diagnosis_id?: string | null;
  notes?: string | null;
};
