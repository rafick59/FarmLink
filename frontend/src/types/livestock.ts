// Cattle only for the prototype (sheep and goats may come back later: add them here).
export type Species = "COW";
export const SPECIES: readonly Species[] = ["COW"];
export type Sex = "FEMALE" | "MALE";
export type AnimalOrigin = "ACQUIRED" | "BORN_ON_FARM" | "ANCESTOR";

export type Animal = {
  id: string;
  farm_id: string;
  ear_tag: string;
  name: string | null;
  species: Species;
  breed: string | null;
  sex: string | null;
  birth_date: string | null;
  weight: number | null;
  photo_url: string | null;
  status: string;
  origin: AnimalOrigin;
  mother_id: string | null;
  father_id: string | null;
  current_zone_id: string | null;
  created_by_id: string | null;
  esp32_device: Esp32Device | null;
};

export type Esp32Device = {
  id: string;
  farm_id: string;
  animal_id: string | null;
  device_identifier: string;
  battery_level: number | null;
  status: string;
  is_active: boolean;
  last_seen_at: string | null;
};

export type AnimalLocation = {
  animal_id: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  current_zone_id: string | null;
  measured_at: string;
  received_at: string;
};

export type NetworkRoute = {
  id: string;
  animal_id: string | null;
  esp32_device_id: string;
  lora_gateway_id: string;
  first_seen_at: string;
  last_seen_at: string;
  message_count: number;
  average_rssi: number | null;
  average_snr: number | null;
  is_current: boolean;
};

export type SensorMeasurement = {
  id: string;
  animal_id: string | null;
  esp32_device_id: string;
  measurement_type: string;
  numeric_value: number | null;
  text_value: string | null;
  unit: string | null;
  measured_at: string;
  received_at: string;
};

export type GatewayReception = {
  id: string;
  animal_id: string | null;
  esp32_device_id: string;
  lora_gateway_id: string;
  message_type: string;
  message_identifier: string;
  signal_strength: number | null;
  signal_to_noise_ratio: number | null;
  received_at: string;
  measured_at: string | null;
};

export type FarmAlert = {
  id: string;
  farm_id: string;
  animal_id: string | null;
  alert_type: string;
  severity: "INFO" | "WARNING" | "CRITICAL";
  status: "ACTIVE" | "READ" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED";
  title: string;
  message: string | null;
  occurred_at: string;
  resolved_at: string | null;
};

/** A parent is an animal already recorded, or a new ancestor (with its own parents, if known). */
export type ParentPayload = { existing_id: string } | { new: AncestorPayload };

export type AncestorPayload = {
  ear_tag?: string;
  name?: string;
  breed?: string;
  birth_date?: string;
  mother?: ParentPayload | null;
  father?: ParentPayload | null;
};

export type CollarPayload = {
  device_identifier: string;
  serial_number: string;
  device_model: string;
  firmware_version: string;
  mac_address?: string;
};

export type FamilyMember = {
  id: string;
  ear_tag: string;
  name: string | null;
  species: Species;
  breed: string | null;
  sex: string | null;
  birth_date: string | null;
  status: string;
  origin: AnimalOrigin;
  mother_id: string | null;
  father_id: string | null;
};

export type AnimalFamily = {
  animal_id: string;
  members: FamilyMember[];
};
