import type { Camera, CameraPayload, CameraStatus } from "../../api/camerasApi";

/** The 4 states of the app (colour + icon + label, never the colour alone). */
export const STATUS_TONE: Record<CameraStatus, "success" | "info" | "error" | "default"> = {
  ok: "success", // normal
  brouillon: "info", // to be tested
  erreur: "error", // alert
  desactivee: "default", // off
};

export type CameraForm = {
  sector_id: string;
  zone_id: string; // "" = no watched zone
  nom: string;
  marque: string;
  modele: string;
  emplacement: string;
  rtsp_host: string;
  rtsp_port: string;
  rtsp_path: string;
  rtsp_username: string;
  rtsp_password: string;
  clear_password: boolean;
  transport: "tcp" | "udp";
};

export function emptyForm(sectorId = ""): CameraForm {
  return {
    sector_id: sectorId,
    zone_id: "",
    nom: "",
    marque: "",
    modele: "",
    emplacement: "",
    rtsp_host: "",
    rtsp_port: "554",
    rtsp_path: "",
    rtsp_username: "",
    rtsp_password: "",
    clear_password: false,
    transport: "tcp",
  };
}

export function formOf(camera: Camera): CameraForm {
  return {
    sector_id: camera.sector_id,
    zone_id: camera.zone_id ?? "",
    nom: camera.nom,
    marque: camera.marque ?? "",
    modele: camera.modele ?? "",
    emplacement: camera.emplacement ?? "",
    rtsp_host: camera.rtsp_host ?? "",
    rtsp_port: String(camera.rtsp_port ?? 554),
    rtsp_path: camera.rtsp_path ?? "",
    rtsp_username: camera.rtsp_username ?? "",
    rtsp_password: "", // never sent back: empty = keep the saved one
    clear_password: false,
    transport: camera.transport,
  };
}

/** Why the form cannot be saved or tested yet (translation key), or null. */
export function formProblem(form: CameraForm, forSaving: boolean): string | null {
  if (forSaving && !form.sector_id) return "cameras.missing.sector";
  if (forSaving && form.nom.trim().length < 2) return "cameras.missing.name";
  if (!form.rtsp_host.trim()) return "cameras.missing.host";
  if (/:\/\/|@|\//.test(form.rtsp_host)) return "cameras.missing.hostOnly";
  const port = Number(form.rtsp_port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return "cameras.missing.port";
  return null;
}

const text = (value: string) => (value.trim() ? value.trim() : null);

/** What is sent; a password is only sent when typed (empty = keep the saved one). */
export function payloadOf(form: CameraForm): CameraPayload {
  const payload: CameraPayload = {
    sector_id: form.sector_id,
    zone_id: form.zone_id || null,
    nom: form.nom.trim(),
    marque: text(form.marque),
    modele: text(form.modele),
    emplacement: text(form.emplacement),
    rtsp_host: form.rtsp_host.trim(),
    rtsp_port: Number(form.rtsp_port),
    rtsp_path: form.rtsp_path.trim(),
    rtsp_username: text(form.rtsp_username),
    transport: form.transport,
  };
  if (form.rtsp_password) payload.rtsp_password = form.rtsp_password;
  if (form.clear_password && !form.rtsp_password) payload.clear_password = true;
  return payload;
}

/** Cameras of a sector (or all), matching the search, in name order. */
export function visibleCameras(cameras: Camera[], sectorId: string, search: string, matches: (q: string, fields: unknown[]) => boolean) {
  return cameras
    .filter((camera) => !sectorId || camera.sector_id === sectorId)
    .filter((camera) => matches(search, [camera.nom, camera.emplacement, camera.marque, camera.modele]))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}
