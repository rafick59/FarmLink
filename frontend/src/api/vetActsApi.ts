import { axiosClient } from "./axiosClient";

export type VetActType = "VACCINATION" | "DEWORMING" | "TREATMENT" | "DIAGNOSIS" | "SCREENING" | "VISIT";

export const DIAGNOSIS_CODES = ["MASTITIS", "LAMENESS", "KETOSIS", "MILK_FEVER", "METRITIS", "PNEUMONIA", "DIGESTIVE_DISORDER", "HEAT", "OTHER"] as const;
export const SEVERITIES = ["MILD", "MODERATE", "SEVERE"] as const;
export const ROUTES = ["ORAL", "INTRAMUSCULAR", "INTRAVENOUS", "SUBCUTANEOUS", "INTRAMAMMARY", "INTRAUTERINE", "TOPICAL", "OTHER"] as const;
export const SCREENING_RESULTS = ["PENDING", "NEGATIVE", "POSITIVE", "DOUBTFUL"] as const;

type Created = { id: string };

async function post(url: string, body: object): Promise<Created> {
  const { data } = await axiosClient.post<Created>(url, body);
  return data;
}

export const createVaccination = (animalId: string, body: object) => post(`/animals/${animalId}/vaccinations`, body);
export const createDeworming = (animalId: string, body: object) => post(`/animals/${animalId}/dewormings`, body);
export const createTreatment = (animalId: string, body: object) => post(`/animals/${animalId}/treatments`, body);
export const createDiagnosis = (animalId: string, body: object) => post(`/animals/${animalId}/diagnoses`, body);
export const createScreening = (animalId: string, body: object) => post(`/animals/${animalId}/screenings`, body);
export const createVisit = (farmId: string, body: object) => post(`/farms/${farmId}/vet-visits`, body);

export async function closeVisit(farmId: string, visitId: string, doneAt: string): Promise<void> {
  await axiosClient.patch(`/farms/${farmId}/vet-visits/${visitId}`, { done_at: doneAt });
}
