import { axiosClient } from "./axiosClient";
import type { CalendarDocument } from "./calendarApi";

/** One entry of the animal's register (care, reproduction, herd events, weights…). */
export type RecordEntry = {
  type: string;
  id: string;
  occurred_on: string;
  occurred_at: string | null;
  author_id: string | null;
  author_name: string | null;
  data: Record<string, unknown>;
  documents: CalendarDocument[];
};

export type MilkEntry = { id: string; quantity_litres: number; produced_at: string };

export async function getAnimalRecord(animalId: string): Promise<RecordEntry[]> {
  const { data } = await axiosClient.get<RecordEntry[]>(`/animals/${animalId}/medical-record`);
  return data;
}

export async function getAnimalMilk(animalId: string): Promise<MilkEntry[]> {
  const { data } = await axiosClient.get<MilkEntry[]>(`/animals/${animalId}/milk`);
  return data;
}
