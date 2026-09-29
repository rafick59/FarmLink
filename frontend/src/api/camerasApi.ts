import { axiosClient } from "./axiosClient";

/**
 * The camera service (farmlink-camera-service), with the same session as FarmPulse:
 * absolute addresses through the app's client, so the token and its renewal apply.
 * Behind nginx it is /api/cameras; on the developer's PC the service runs on :8100.
 */
const camerasUrl = import.meta.env.VITE_CAMERAS_API_URL ?? "http://localhost:8100/api/cameras";

export type CameraStatus = "brouillon" | "ok" | "erreur" | "desactivee";

export type Camera = {
  id: string;
  farm_id: string;
  sector_id: string;
  nom: string;
  marque: string | null;
  modele: string | null;
  emplacement: string | null;
  // Only given to those who manage the cameras (never the password).
  rtsp_host: string | null;
  rtsp_port: number | null;
  rtsp_path: string | null;
  rtsp_username: string | null;
  has_password: boolean;
  transport: "tcp" | "udp";
  statut: CameraStatus;
  enabled: boolean;
  analysis_enabled: boolean;
  analyses: string[];
  version: number;
  last_test_at: string | null;
  last_error: string | null;
  flux_info: { codec: string | null; resolution: string | null; fps: number | null } | null;
  has_snapshot: boolean;
  /** What the reader says of this camera (null: not being read for the analysis). */
  reading: CameraReading | null;
  created_at: string;
  updated_at: string;
};

export type CameraReading = {
  state: "starting" | "reading" | "reconnecting" | "stopped";
  since: string | null;
  error: string | null;
  fps: number | null;
  width: number | null;
  frames: number | null;
  last_frame_at: string | null;
};

export type CameraPayload = {
  sector_id: string;
  nom: string;
  marque?: string | null;
  modele?: string | null;
  emplacement?: string | null;
  rtsp_host: string;
  rtsp_port: number;
  rtsp_path: string;
  rtsp_username?: string | null;
  rtsp_password?: string;
  clear_password?: boolean;
  transport: "tcp" | "udp";
};

export type StreamTestResult = {
  ok: boolean;
  error: string | null;
  codec: string | null;
  resolution: string | null;
  fps: number | null;
  snapshot: string | null; // data:image/jpeg;base64,…
  tested_at: string;
};

export type CameraAccess = { farm_id: string; role: string; can_view: boolean; can_manage: boolean };
export type CameraSector = { id: string; name: string; camera_count: number };
export type CameraAuditEntry = {
  id: string;
  action: string;
  details: Record<string, unknown>;
  user_id: string;
  created_at: string;
};

const farm = (farmId: string) => `${camerasUrl}/farms/${farmId}`;

export async function getCameraAccess(farmId: string): Promise<CameraAccess> {
  return (await axiosClient.get<CameraAccess>(`${farm(farmId)}/access`)).data;
}

export async function getCameraSectors(farmId: string): Promise<CameraSector[]> {
  return (await axiosClient.get<CameraSector[]>(`${farm(farmId)}/sectors`)).data;
}

export async function getCameras(farmId: string): Promise<Camera[]> {
  return (await axiosClient.get<Camera[]>(farm(farmId))).data;
}

export async function createCamera(farmId: string, payload: CameraPayload): Promise<Camera> {
  return (await axiosClient.post<Camera>(farm(farmId), payload)).data;
}

export async function updateCamera(farmId: string, cameraId: string, payload: Partial<CameraPayload>): Promise<Camera> {
  return (await axiosClient.patch<Camera>(`${farm(farmId)}/${cameraId}`, payload)).data;
}

export async function deleteCamera(farmId: string, cameraId: string): Promise<void> {
  await axiosClient.delete(`${farm(farmId)}/${cameraId}`);
}

export async function setCameraEnabled(farmId: string, cameraId: string, enabled: boolean): Promise<Camera> {
  return (await axiosClient.post<Camera>(`${farm(farmId)}/${cameraId}/${enabled ? "enable" : "disable"}`)).data;
}

export async function setCameraAnalysis(farmId: string, cameraId: string, running: boolean): Promise<Camera> {
  return (await axiosClient.post<Camera>(`${farm(farmId)}/${cameraId}/analysis/${running ? "start" : "stop"}`)).data;
}

/** Test the typed settings; nothing is saved. With cameraId, its saved password is used. */
export async function testStreamSettings(
  farmId: string,
  settings: Omit<CameraPayload, "sector_id" | "nom" | "marque" | "modele" | "emplacement"> & { camera_id?: string },
): Promise<StreamTestResult> {
  return (await axiosClient.post<StreamTestResult>(`${farm(farmId)}/test`, settings)).data;
}

export async function testCamera(farmId: string, cameraId: string): Promise<{ camera: Camera; test: StreamTestResult }> {
  return (await axiosClient.post<{ camera: Camera; test: StreamTestResult }>(`${farm(farmId)}/${cameraId}/test`)).data;
}

export async function fetchCameraSnapshot(farmId: string, cameraId: string): Promise<Blob> {
  return (await axiosClient.get<Blob>(`${farm(farmId)}/${cameraId}/snapshot`, { responseType: "blob" })).data;
}

export async function getCameraAudit(farmId: string, cameraId: string): Promise<CameraAuditEntry[]> {
  return (await axiosClient.get<CameraAuditEntry[]>(`${farm(farmId)}/${cameraId}/audit`)).data;
}

/**
 * Live video (farmlink-camera-service/live): WebRTC from the MediaMTX gateway.
 * Behind nginx it is /live; on the developer's PC (or a phone on the farm WiFi) the gateway
 * listens on port 8889 of the same machine as FarmPulse.
 */
export const liveBaseUrl = (): string =>
  import.meta.env.VITE_LIVE_URL ?? `${window.location.protocol}//${window.location.hostname}:8889`;

export type LiveTicket = {
  camera_id: string;
  path: string;
  whep_path: string;
  ticket: string;
  expires_at: string;
};

/** A short ticket to watch this camera (every member of the farm). */
export async function getLiveTicket(farmId: string, cameraId: string): Promise<LiveTicket> {
  return (await axiosClient.post<LiveTicket>(`${farm(farmId)}/${cameraId}/live`)).data;
}
