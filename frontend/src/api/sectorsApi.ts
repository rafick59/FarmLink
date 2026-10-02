import { axiosClient } from "./axiosClient";

export type Sector = {
  id: string;
  farm_id: string;
  name: string;
  description: string | null;
  /** The zone of the farm map it lies in (a zone holds several sectors). */
  zone_id: string | null;
  created_at: string;
  updated_at: string;
};

export type SectorPayload = { name: string; description: string | null; zone_id: string | null };

export async function getSectors(farmId: string): Promise<Sector[]> {
  const { data } = await axiosClient.get<Sector[]>(`/farms/${farmId}/sectors`);
  return data;
}

export async function createSector(farmId: string, payload: SectorPayload): Promise<Sector> {
  const { data } = await axiosClient.post<Sector>(`/farms/${farmId}/sectors`, payload);
  return data;
}

export async function updateSector(sectorId: string, payload: Partial<SectorPayload>): Promise<Sector> {
  const { data } = await axiosClient.patch<Sector>(`/sectors/${sectorId}`, payload);
  return data;
}

export async function deleteSector(sectorId: string): Promise<void> {
  await axiosClient.delete(`/sectors/${sectorId}`);
}
