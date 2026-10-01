import { axiosClient } from "./axiosClient";
import type { FarmCreatePayload, FarmLayoutPayload, FarmMember, FarmMemberRole, FarmTopology, FarmZone, FarmZoneCreate, FarmZoneUpdate } from "../types/operations";

export async function getFarm(farmId: string): Promise<FarmTopology> {
  const { data } = await axiosClient.get<FarmTopology>(`/farms/${farmId}`);
  return data;
}

export async function createFarm(payload: FarmCreatePayload): Promise<FarmTopology> {
  const { data } = await axiosClient.post<FarmTopology>("/farms", payload);
  return data;
}

export async function updateFarm(
  farmId: string,
  payload: Partial<Record<"name" | "owner_name" | "address" | "city" | "region" | "postal_code" | "country", string | null>>,
): Promise<FarmTopology> {
  const { data } = await axiosClient.patch<FarmTopology>(`/farms/${farmId}`, payload);
  return data;
}

/** Everything at once (platform administrator only): details, outline, zones, LoRa gateways. */
export async function updateFarmLayout(farmId: string, payload: FarmLayoutPayload): Promise<FarmTopology> {
  const { data } = await axiosClient.put<FarmTopology>(`/farms/${farmId}/layout`, payload);
  return data;
}

/** Archive (true) or restore (false): nothing is deleted. */
export async function setFarmArchived(farmId: string, archived: boolean): Promise<FarmTopology> {
  const { data } = await axiosClient.post<FarmTopology>(`/farms/${farmId}/${archived ? "archive" : "restore"}`);
  return data;
}

export async function getFarmMembers(farmId: string): Promise<FarmMember[]> {
  const { data } = await axiosClient.get<FarmMember[]>(`/farms/${farmId}/members`);
  return data;
}

export async function assignFarmMember(
  farmId: string,
  payload: { user_id: string; role_name: FarmMemberRole },
): Promise<FarmMember> {
  const { data } = await axiosClient.put<FarmMember>(`/farms/${farmId}/members`, payload);
  return data;
}

export async function createFarmEmployee(
  farmId: string,
  payload: {
    email: string;
    full_name: string;
    phone?: string | null;
    password: string;
    role_name: "FARM_MANAGER" | "FARM_WORKER";
  },
): Promise<FarmMember> {
  const { data } = await axiosClient.post<FarmMember>(`/farms/${farmId}/employees`, payload);
  return data;
}

export async function updateFarmMember(
  farmId: string,
  userId: string,
  payload: {
    email?: string;
    full_name?: string;
    role_name?: "FARM_MANAGER" | "FARM_WORKER";
  },
): Promise<FarmMember> {
  const { data } = await axiosClient.patch<FarmMember>(
    `/farms/${farmId}/members/${userId}`,
    payload,
  );
  return data;
}

export async function changeFarmMemberPassword(
  farmId: string,
  userId: string,
  password: string,
): Promise<void> {
  await axiosClient.patch(`/farms/${farmId}/members/${userId}/password`, { password });
}

export async function setFarmMemberStatus(
  farmId: string,
  userId: string,
  active: boolean,
): Promise<FarmMember> {
  const { data } = await axiosClient.patch<FarmMember>(`/farms/${farmId}/members/${userId}/status`, { active });
  return data;
}

export async function removeFarmMember(farmId: string, userId: string): Promise<void> {
  await axiosClient.delete(`/farms/${farmId}/members/${userId}`);
}

export async function getFarmZones(farmId: string): Promise<FarmZone[]> {
  const { data } = await axiosClient.get<FarmZone[]>(`/farms/${farmId}/zones`);
  return data;
}

export async function getZones(): Promise<FarmZone[]> {
  const { data } = await axiosClient.get<FarmZone[]>("/zones");
  return data;
}

export async function createFarmZone(farmId: string, payload: FarmZoneCreate): Promise<FarmZone> {
  const { data } = await axiosClient.post<FarmZone>(`/farms/${farmId}/zones`, payload);
  return data;
}

export async function deleteFarmZone(zoneId: string): Promise<void> {
  await axiosClient.delete(`/zones/${zoneId}`);
}

export async function updateFarmZone(zoneId: string, payload: FarmZoneUpdate): Promise<FarmZone> {
  const { data } = await axiosClient.patch<FarmZone>(`/zones/${zoneId}`, payload);
  return data;
}
