import { axiosClient } from "./axiosClient";
import type {
  Diagnosis,
  DiagnosisPayload,
  Treatment,
  TreatmentPayload,
} from "../types/veterinary";

export async function getAnimalDiagnoses(animalId: string): Promise<Diagnosis[]> {
  const { data } = await axiosClient.get<Diagnosis[]>(`/animals/${animalId}/diagnoses`);
  return data;
}

export async function addAnimalDiagnosis(
  animalId: string,
  payload: DiagnosisPayload,
): Promise<Diagnosis> {
  const { data } = await axiosClient.post<Diagnosis>(`/animals/${animalId}/diagnoses`, payload);
  return data;
}

/** A full replacement, so the server re-checks every rule of the diagnosis. */
export async function updateAnimalDiagnosis(
  animalId: string,
  diagnosisId: string,
  payload: DiagnosisPayload,
): Promise<Diagnosis> {
  const { data } = await axiosClient.put<Diagnosis>(
    `/animals/${animalId}/diagnoses/${diagnosisId}`,
    payload,
  );
  return data;
}

export async function getAnimalTreatments(animalId: string): Promise<Treatment[]> {
  const { data } = await axiosClient.get<Treatment[]>(`/animals/${animalId}/treatments`);
  return data;
}

export async function addAnimalTreatment(
  animalId: string,
  payload: TreatmentPayload,
): Promise<Treatment> {
  const { data } = await axiosClient.post<Treatment>(`/animals/${animalId}/treatments`, payload);
  return data;
}

export async function updateAnimalTreatment(
  animalId: string,
  treatmentId: string,
  payload: Partial<TreatmentPayload>,
): Promise<Treatment> {
  const { data } = await axiosClient.patch<Treatment>(
    `/animals/${animalId}/treatments/${treatmentId}`,
    payload,
  );
  return data;
}
