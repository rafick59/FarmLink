export type DeviceStatus = "online" | "offline" | "maintenance" | "disabled" | "unknown";

export type LoRaNode = {
  id: string;
  farm_id: string;
  zone_id: string | null;
  name: string;
  hardware_id: string;
  network_address: string | null;
  ip_address: string | null;
  communication_protocol: string | null;
  firmware_version: string | null;
  description: string | null;
  frequency_band: string;
  latitude: number | null;
  longitude: number | null;
  coverage_radius_meters: number | null;
  status: DeviceStatus;
  is_active: boolean;
  last_seen_at: string | null;
};

export type NewLoRaNode = {
  farm_id: string;
  name: string;
  hardware_id: string;
  network_address: string;
  frequency_band: "EU868" | "US915" | "AS923" | "OTHER";
  communication_protocol: "MQTT";
  firmware_version: string;
  ip_address?: string;
  latitude: number;
  longitude: number;
  coverage_radius_meters?: number;
  status?: DeviceStatus;
};
