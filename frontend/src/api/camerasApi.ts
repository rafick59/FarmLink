import { useAuthStore } from "../store/authStore";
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
  /** The farm map zone it watches (null: none chosen). */
  zone_id?: string | null;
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
  /** The picture size asked from the Cameras tab (null: as the camera sends it). */
  resolution?: string | null;
  has_snapshot: boolean;
  /** The sharp full-size picture the drawings are made on (null: not taken yet). */
  reference: CameraReference | null;
  /** Drawn on the reference image, in proportions of the image (0 to 1). */
  places: CameraPlace[];
  lines: CameraLine[];
  /** Where it stands on the farm map (null: not placed yet). */
  placement?: CameraPlacement | null;
  /** What the reader says of this camera (null: not being read for the analysis). */
  reading: CameraReading | null;
  created_at: string;
  updated_at: string;
};

/** A camera on the farm map: its position (GeoJSON point, [longitude, latitude]). */
export type CameraPlacement = { position: { type: "Point"; coordinates: [number, number] }; bearing: number; field_of_view: number; range_m: number };

export type CameraReference = { taken_at: string; width: number; height: number };

/** A point of the image, in proportions: [x (0 left → 1 right), y (0 top → 1 bottom)]. */
export type ImagePoint = [number, number];
export type PlaceKind = "auge" | "abreuvoir" | "repos" | "couloir" | "interdite" | "zone";
/** Who a line counts; « humain »: anonymous, no picture kept. */
// What a line counts: cattle and people for the prototype.
export type CountedAnimal = "vache" | "humain";

export type PlaceRules = { human_alert: boolean; animal_alert: boolean; dog_alert: boolean; track_time: boolean };

/** A surface drawn on the camera's image (feeder, water trough, forbidden area…). */
export type CameraPlace = {
  id?: string;
  name: string;
  kind: PlaceKind;
  polygon: ImagePoint[];
  farm_zone_id: string | null;
  /** This camera wins when another one sees the same farm zone. */
  owner: boolean;
  rules: PlaceRules;
};

/**
 * A crossing line drawn on the camera's image. Zone A lies on its a_side, looking from its
 * first point towards its last: crossing towards the other side = going from A to B.
 */
export type CameraLine = {
  id?: string;
  name: string;
  zone_a_id: string;
  zone_b_id: string;
  image: { points: ImagePoint[]; a_side: "left" | "right" };
  counts: CountedAnimal[];
  geometry?: unknown;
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
  zone_id?: string | null;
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

/** Place the camera on the farm map ([longitude, latitude]), or take it off (null). */
export async function setCameraPlacement(farmId: string, cameraId: string, position: [number, number] | null): Promise<Camera> {
  const body = position ? { position: { type: "Point", coordinates: position } } : { position: null };
  return (await axiosClient.put<Camera>(`${farm(farmId)}/${cameraId}/placement`, body)).data;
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

/** A line passage on the farm (any camera), for the « Événements » page. */
export type FarmEvent = {
  id: string;
  camera_id: string;
  camera_name: string;
  line_id: string;
  line_name: string;
  kind: string;
  direction: "entree" | "sortie";
  zone_from_id: string;
  zone_to_id: string;
  occurred_at: string;
  confidence: number;
  has_image: boolean;
};
export type FarmEvents = { since: string; totals: { entrees: number; sorties: number }; events: FarmEvent[] };

export async function getFarmEvents(
  farmId: string,
  params: { from?: string; camera_id?: string; direction?: "entree" | "sortie"; limit?: number } = {},
): Promise<FarmEvents> {
  return (await axiosClient.get<FarmEvents>(`${farm(farmId)}/passages`, { params })).data;
}

/** The blurred picture of a passage (the notification's), for the farm's members. */
export async function fetchPassageImage(farmId: string, passageId: string): Promise<Blob> {
  return (await axiosClient.get<Blob>(`${farm(farmId)}/passages/${passageId}/image`, { responseType: "blob" })).data;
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

/** Take the reference image now (owner and administrator): the drawings are made on it. */
export async function takeReference(farmId: string, cameraId: string): Promise<Camera> {
  return (await axiosClient.post<Camera>(`${farm(farmId)}/${cameraId}/reference`)).data;
}

export async function fetchReferenceImage(farmId: string, cameraId: string): Promise<Blob> {
  return (await axiosClient.get<Blob>(`${farm(farmId)}/${cameraId}/reference`, { responseType: "blob" })).data;
}

/** Replaces all the places and lines of the camera (published for the analysis). */
export async function saveDrawings(farmId: string, cameraId: string, drawings: { places: CameraPlace[]; lines: CameraLine[] }): Promise<Camera> {
  return (await axiosClient.put<Camera>(`${farm(farmId)}/${cameraId}/drawings`, drawings)).data;
}

// --- The processor's analysis: passages over lines, and what it sees live ----------------------

export type VisionKind = "humain" | "vache" | "mouton" | "chevre" | "chien" | "vehicule";

export type Passage = {
  id: string;
  line_id: string;
  line_name: string;
  kind: VisionKind;
  /** entree = from zone A's side into zone B; sortie = back towards zone A. */
  direction: "entree" | "sortie";
  zone_from_id: string;
  zone_to_id: string;
  occurred_at: string;
  confidence: number;
  track_id: number | null;
};

export type PassageCounts = { entrees: number; sorties: number; presents: number };

export type Passages = {
  since: string;
  until: string;
  totals: PassageCounts;
  lines: (PassageCounts & { line_id: string; line_name: string })[];
  events: Passage[];
};

/** The passages of a camera, from midnight today (farm time) unless « from » is given. */
export async function getPassages(farmId: string, cameraId: string, params: { from?: string; to?: string; classe?: VisionKind } = {}): Promise<Passages> {
  return (await axiosClient.get<Passages>(`${farm(farmId)}/${cameraId}/passages`, { params })).data;
}

/** One object seen by the processor, in proportions of the image (y down). */
export type SeenObject = {
  track_id: number | null;
  kind: VisionKind;
  confidence: number;
  box: [number, number, number, number];
  foot: [number, number];
  /** Touches the bottom edge: its feet are cut, it is not counted. */
  cut: boolean;
};

export type VisionDetections = { frame_seq: number; captured_at: string; width: number; height: number; objects: SeenObject[]; inference_ms: number };

export type VisionEvent = { type: "detections"; data: VisionDetections } | { type: "passage"; data: Passage & { event_id: string } };

/**
 * The live analysis (Server-Sent Events read with fetch, so that the session goes with it).
 * Calls onEvent for each message until the signal aborts. Throws when it cannot start.
 */
export async function streamVision(farmId: string, cameraId: string, onEvent: (event: VisionEvent) => void, signal: AbortSignal, onOpen?: () => void): Promise<void> {
  const token = useAuthStore.getState().accessToken;
  const response = await fetch(`${farm(farmId)}/${cameraId}/vision/stream`, {
    headers: token ? { Authorization: `Bearer ${token}`, Accept: "text/event-stream" } : { Accept: "text/event-stream" },
    signal,
  });
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
  onOpen?.();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    let end = buffer.indexOf("\n\n");
    while (end >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      end = buffer.indexOf("\n\n");
      let name = "";
      let data = "";
      for (const row of block.split("\n")) {
        if (row.startsWith("event: ")) name = row.slice(7);
        else if (row.startsWith("data: ")) data += row.slice(6);
      }
      if ((name === "detections" || name === "passage") && data) {
        try {
          onEvent({ type: name, data: JSON.parse(data) } as VisionEvent);
        } catch {
          /* a broken message is skipped */
        }
      }
    }
  }
}

/** The picture size of a camera: for an IP Webcam phone, the sizes it offers (smallest first). */
export type CameraQuality = {
  resolution: string | null;
  current: string | null;
  available: string[];
  remote: boolean;
  recommended: string;
};

export async function getCameraQuality(farmId: string, cameraId: string): Promise<CameraQuality> {
  return (await axiosClient.get<CameraQuality>(`${farm(farmId)}/${cameraId}/quality`)).data;
}

/** Owner and administrator: ask the camera for this size (null: its own setting). */
export async function setCameraQuality(farmId: string, cameraId: string, resolution: string | null): Promise<Camera> {
  return (await axiosClient.put<Camera>(`${farm(farmId)}/${cameraId}/quality`, { resolution })).data;
}
