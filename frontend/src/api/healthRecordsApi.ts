import { axiosClient } from "./axiosClient";
import type { HealthRecord, RegisterName } from "../types/healthRecords";

/** The payload of a register entry, minus the fields the server fills in itself. */
export type HealthRecordPayload = Record<string, unknown>;

export async function getHealthRecords<T extends HealthRecord>(
  animalId: string,
  register: RegisterName,
): Promise<T[]> {
  const { data } = await axiosClient.get<T[]>(`/animals/${animalId}/${register}`);
  return data;
}

export async function addHealthRecord<T extends HealthRecord>(
  animalId: string,
  register: RegisterName,
  payload: HealthRecordPayload,
): Promise<T> {
  const { data } = await axiosClient.post<T>(`/animals/${animalId}/${register}`, payload);
  return data;
}

/** A full replacement: the server re-checks the register's own rules on every correction. */
export async function updateHealthRecord<T extends HealthRecord>(
  animalId: string,
  register: RegisterName,
  recordId: string,
  payload: HealthRecordPayload,
): Promise<T> {
  const { data } = await axiosClient.put<T>(
    `/animals/${animalId}/${register}/${recordId}`,
    payload,
  );
  return data;
}
