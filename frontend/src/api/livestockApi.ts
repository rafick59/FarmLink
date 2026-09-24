import { axiosClient } from "./axiosClient";
import type { Animal, AnimalLocation, FarmAlert, GatewayReception, NetworkRoute, SensorMeasurement } from "../types/livestock";

export async function getAnimals(): Promise<Animal[]> {
  const { data } = await axiosClient.get<Animal[]>("/animals");
  return data;
}

export async function createAnimal(payload: {
  farm_id: string;
  ear_tag: string;
  name?: string;
  species: "COW" | "SHEEP" | "GOAT";
  age_months: number;
  weight: number;
  breed?: string;
  sex?: "FEMALE" | "MALE" | "UNKNOWN";
  esp32: {
    device_identifier: string;
    serial_number: string;
    device_model: string;
    firmware_version: string;
    mac_address?: string;
  };
}): Promise<Animal> {
  const { data } = await axiosClient.post<Animal>("/animals", payload);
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
