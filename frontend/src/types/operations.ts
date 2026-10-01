export type Metric = {
  label: string;
  value: string;
  detail: string;
};

export type DashboardSummary = {
  metrics: Metric[];
};

export type PolygonGeometry = {
  type: "Polygon";
  coordinates: number[][][];
};

export type Farm = {
  id: string;
  name: string;
  code: string;
  owner_name: string | null;
  address?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  postal_code?: string | null;
  status: string;
  boundary: PolygonGeometry;
  lora_gateway_count: number;
  zone_count: number;
};

export type LoRaGateway = {
  id: string;
  zone_id: string | null;
  name: string;
  hardware_id: string;
  network_address: string | null;
  ip_address: string | null;
  frequency_band: string;
  communication_protocol: string | null;
  firmware_version: string | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
  last_seen_at: string | null;
  is_active?: boolean;
};

export type FarmTopology = Farm & {
  lora_gateways: LoRaGateway[];
  capabilities: FarmCapabilities;
};

export type FarmZone = {
  id: string;
  farm_id: string;
  name: string;
  code: string | null;
  zone_type: string;
  is_restricted: boolean;
  entry_alert_enabled: boolean;
  exit_alert_enabled: boolean;
  description: string | null;
  boundary: PolygonGeometry;
  /** The sector of the farm it belongs to (null: none). */
  sector_id?: string | null;
};

export type FarmZoneCreate = {
  name: string;
  zone_type: string;
  is_restricted: boolean;
  entry_alert_enabled: boolean;
  exit_alert_enabled: boolean;
  description?: string;
  boundary: PolygonGeometry;
  sector_id?: string | null;
};

export type FarmZoneUpdate = {
  name?: string;
  zone_type?: string;
  is_restricted?: boolean;
  entry_alert_enabled?: boolean;
  exit_alert_enabled?: boolean;
  description?: string;
  boundary?: PolygonGeometry;
  sector_id?: string | null;
};

/** The full edit of a farm (platform administrator): an item without id is new, an existing
 * item left out is deleted. */
export type FarmLayoutPayload = {
  name: string;
  owner_name: string | null;
  address: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  postal_code: string | null;
  boundary: PolygonGeometry;
  zones: Array<Omit<FarmZoneCreate, "description" | "sector_id"> & { id: string | null; description: string | null; sector_id: string | null }>;
  lora_gateways: Array<{
    id: string | null;
    name: string;
    hardware_id: string;
    network_address: string;
    frequency_band: "EU868" | "US915" | "AS923" | "OTHER";
    communication_protocol: "MQTT";
    firmware_version: string;
    ip_address: string | null;
    latitude: number | null;
    longitude: number | null;
    is_active: boolean;
  }>;
};

export type FarmCreatePayload = {
  name: string;
  address?: string;
  city?: string;
  region?: string;
  country?: string;
  postal_code?: string;
  boundary: PolygonGeometry;
  zones: Array<{
    name: string;
    zone_type: string;
    is_restricted: boolean;
    entry_alert_enabled: boolean;
    exit_alert_enabled: boolean;
    boundary: PolygonGeometry;
  }>;
  lora_gateways: Array<{
    name: string;
    hardware_id: string;
    network_address: string;
    frequency_band: "EU868" | "US915" | "AS923" | "OTHER";
    communication_protocol: "MQTT";
    firmware_version: string;
    ip_address?: string;
    latitude: number;
    longitude: number;
  }>;
};

export type FarmMemberRole = "FARM_OWNER" | "FARM_MANAGER" | "VETERINARIAN" | "FARM_WORKER" | "READ_ONLY";

export type FarmCapabilities = {
  can_manage_users: boolean;
  can_manage_infrastructure: boolean;
  can_manage_animals: boolean;
  can_record_animal_data: boolean;
  can_manage_health: boolean;
  can_edit_details?: boolean;
  can_archive?: boolean;
  can_manage_zones?: boolean;
};

export type FarmMember = {
  user_id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  role_name: string;
  active: boolean;
  can_manage_farm: boolean;
  can_manage_users: boolean;
  can_manage_infrastructure: boolean;
  can_create_zones: boolean;
  can_manage_animals: boolean;
  can_record_animal_data: boolean;
  can_manage_health: boolean;
};

export type InfrastructureDevice = {
  id: string;
  name: string;
  device_type: string;
  status: string;
  last_seen_at: string | null;
};

export type InfrastructureSummary = {
  metrics: Metric[];
  devices: InfrastructureDevice[];
};

export type PermissionSummary = {
  metrics: Metric[];
  roles: string[];
};
