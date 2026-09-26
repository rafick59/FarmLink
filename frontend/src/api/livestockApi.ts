import { axiosClient } from "./axiosClient";
import type {
  Animal,
  AnimalFamily,
  AnimalLocation,
  CollarPayload,
  FarmAlert,
  GatewayReception,
  NetworkRoute,
  ParentPayload,
  SensorMeasurement,
  Sex,
  Species,
} from "../types/livestock";

export async function getAnimals(): Promise<Animal[]> {
  const { data } = await axiosClient.get<Animal[]>("/animals");
  return data;
}

/** The herd plus the pedigree-only ancestors (hors ferme), to choose parents from. */
export async function getAnimalsWithAncestors(): Promise<Animal[]> {
  const { data } = await axiosClient.get<Animal[]>("/animals", { params: { include_ancestors: true } });
  return data;
}

export async function createAnimal(payload: {
  farm_id: string;
  ear_tag: string;
  name?: string;
  species: Species;
  birth_date: string;
  weight: number;
  breed: string;
  sex: Sex;
  mother?: ParentPayload | null;
  father?: ParentPayload | null;
  esp32: CollarPayload;
}): Promise<Animal> {
  const { data } = await axiosClient.post<Animal>("/animals", payload);
  return data;
}

export async function createBirth(payload: {
  mother_id: string;
  father?: ParentPayload | null;
  ear_tag: string;
  name?: string;
  sex: Sex;
  breed: string;
  birth_date: string;
  weight?: number;
  esp32?: CollarPayload | null;
}): Promise<Animal> {
  const { data } = await axiosClient.post<Animal>("/animals/births", payload);
  return data;
}

/** Only the fields present are changed; mother/father set to null record an unknown parent. */
export async function updateAnimal(
  animalId: string,
  payload: Partial<{ name: string; breed: string; sex: Sex; birth_date: string; mother: ParentPayload | null; father: ParentPayload | null }>,
): Promise<Animal> {
  const { data } = await axiosClient.patch<Animal>(`/animals/${animalId}`, payload);
  return data;
}

export async function getAnimalFamily(animalId: string): Promise<AnimalFamily> {
  const { data } = await axiosClient.get<AnimalFamily>(`/animals/${animalId}/family`);
  return data;
}

export async function getAnimal(animalId: string): Promise<Animal> {
  const { data } = await axiosClient.get<Animal>(`/animals/${animalId}`);
  return data;
}

export async function getCurrentAnimalLocation(animalId: string): Promise<AnimalLocation | null> {
  const { data } = await axiosClient.get<AnimalLocation | null>(`/animals/${animalId}/current-location`);
  return data;
}

export async function getAnimalLocationHistory(animalId: string): Promise<AnimalLocation[]> {
  const { data } = await axiosClient.get<AnimalLocation[]>(`/animals/${animalId}/location-history`);
  return data;
}

export async function getAnimalRouteHistory(animalId: string): Promise<NetworkRoute[]> {
  const { data } = await axiosClient.get<NetworkRoute[]>(`/animals/${animalId}/network-route-history`);
  return data;
}

export async function getAnimalMeasurements(animalId: string): Promise<SensorMeasurement[]> {
  const { data } = await axiosClient.get<SensorMeasurement[]>(`/animals/${animalId}/measurements`);
  return data;
}

export async function getDeviceReceptions(deviceId: string): Promise<GatewayReception[]> {
  const { data } = await axiosClient.get<GatewayReception[]>(`/esp32-devices/${deviceId}/receptions`);
  return data;
}

export async function createEsp32Device(payload: {
  farm_id: string;
  animal_id: string;
  device_identifier: string;
  serial_number: string;
  device_model: string;
  firmware_version: string;
  mac_address?: string;
  status: "OFFLINE";
}): Promise<void> {
  await axiosClient.post("/esp32-devices", payload);
}

export async function getAlerts(): Promise<FarmAlert[]> {
  const { data } = await axiosClient.get<FarmAlert[]>("/alerts");
  return data;
}

export async function updateAlert(
  alertId: string,
  status: FarmAlert["status"],
): Promise<FarmAlert> {
  const { data } = await axiosClient.patch<FarmAlert>(`/alerts/${alertId}`, { status });
  return data;
}

export async function recordWeight(payload: {
  animal_id: string;
  weight_kg: number;
  measured_at: string;
}): Promise<void> {
  await axiosClient.post("/weights", payload);
}

export async function recordHealth(payload: {
  animal_id: string;
  record_type: "OBSERVATION" | "DIAGNOSIS" | "VACCINATION" | "TREATMENT" | "VETERINARY_VISIT";
  recorded_at: string;
  details?: string;
}): Promise<void> {
  await axiosClient.post("/health", payload);
}

export async function recordMilk(payload: {
  animal_id: string;
  produced_at: string;
  quantity_litres: number;
}): Promise<void> {
  await axiosClient.post("/milk", payload);
}

export async function recordReproduction(payload: {
  animal_id: string;
  event_type: "MATING" | "INSEMINATION" | "PREGNANCY" | "BIRTH" | "LACTATION";
  occurred_at: string;
  details?: string;
}): Promise<void> {
  await axiosClient.post("/reproduction", payload);
}

export type MovementType = "ENTRY" | "SALE" | "CULL" | "DEATH";

export type Movement = {
  id: string;
  animal_id: string;
  movement_type: MovementType;
  occurred_on: string;
  cause: string | null;
  counterparty: string | null;
  notes: string | null;
};

export async function getAnimalMovements(animalId: string): Promise<Movement[]> {
  const { data } = await axiosClient.get<Movement[]>(`/animals/${animalId}/movements`);
  return data;
}

export async function addAnimalMovement(
  animalId: string,
  payload: { movement_type: MovementType; occurred_on: string; cause?: string; counterparty?: string },
): Promise<Movement> {
  const { data } = await axiosClient.post<Movement>(`/animals/${animalId}/movements`, payload);
  return data;
}

/** Only for a data-entry mistake: refused (409) once the animal has a record. */
export async function deleteAnimal(animalId: string): Promise<void> {
  await axiosClient.delete(`/animals/${animalId}`);
}
