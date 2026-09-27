/** The six health registers of an animal. `path` is the API segment. */
export const REGISTERS = [
  "vaccinations",
  "dewormings",
  "screenings",
  "clinical-exams",
  "mastitis",
  "lameness",
] as const;
export type RegisterName = (typeof REGISTERS)[number];

type RecordBase = {
  id: string;
  farm_id: string;
  animal_id: string;
  recorded_by: string | null;
  /** The author's farm role, so a veterinarian's entry can be told from a breeder's. */
  recorded_role: string;
  notes: string | null;
  created_at: string;
};

export type Vaccination = RecordBase & {
  administered_on: string;
  vaccine: string;
  disease: string | null;
  batch_number: string | null;
  dose: string | null;
  booster_due_on: string | null;
};

export type Deworming = RecordBase & {
  administered_on: string;
  product: string;
  dose: string | null;
  next_due_on: string | null;
};

export const SCREENING_RESULTS = ["PENDING", "NEGATIVE", "POSITIVE", "DOUBTFUL"] as const;

export type Screening = RecordBase & {
  tested_on: string;
  disease: string;
  sample_type: string | null;
  result: string;
  laboratory: string | null;
};

export type ClinicalExam = RecordBase & {
  examined_at: string;
  temperature_c: number | null;
  heart_rate_bpm: number | null;
  respiratory_rate: number | null;
  weight_kg: number | null;
  body_condition_score: number | null;
};

export const QUARTERS = ["FL", "FR", "RL", "RR"] as const;
export const CMT_SCORES = ["N", "T", "1", "2", "3"] as const;

export type MastitisRecord = RecordBase & {
  detected_on: string;
  quarter: string;
  cmt_score: string | null;
  germ: string | null;
  clinical: boolean;
};

export const LIMBS = ["FL", "FR", "HL", "HR"] as const;

export type LamenessRecord = RecordBase & {
  observed_on: string;
  limb: string;
  lesion: string | null;
  trimmed: boolean;
  score: number;
};

export type HealthRecord =
  | Vaccination
  | Deworming
  | Screening
  | ClinicalExam
  | MastitisRecord
  | LamenessRecord;
