import { axiosClient } from "./axiosClient";

/** The farm map's background image (plan, drone photo), kept by FarmLink. */

export type MapBackgroundCalibration = {
  /** 4 points of the image (pixels) and where they fall on the map ([longitude, latitude]). */
  points: { image: [number, number]; map: [number, number] }[];
  opacity: number;
};

export type MapBackgroundImage = {
  id: string;
  farm_id: string;
  /** Versioned address under the API (never changes for a given image). */
  url: string;
  width: number;
  height: number;
  size_bytes: number;
  calibration: MapBackgroundCalibration | null;
  exif_gps: { lat: number; lon: number } | null;
  gimbal_pitch: number | null;
  oblique: boolean;
  is_active: boolean;
  created_at: string;
  created_by: string | null;
  created_by_name: string | null;
};

const farm = (farmId: string) => `/farms/${farmId}/map`;

/** The current version, or null. The browser revalidates it with its ETag (304). */
export async function getActiveBackground(farmId: string): Promise<MapBackgroundImage | null> {
  const response = await axiosClient.get<MapBackgroundImage | "">(`${farm(farmId)}/background`);
  return response.status === 204 || !response.data ? null : response.data;
}

export async function getBackgroundVersions(farmId: string): Promise<MapBackgroundImage[]> {
  return (await axiosClient.get<MapBackgroundImage[]>(`${farm(farmId)}/backgrounds`)).data;
}

export async function uploadBackground(farmId: string, file: File, onProgress?: (percent: number) => void): Promise<MapBackgroundImage> {
  const body = new FormData();
  body.append("file", file);
  const response = await axiosClient.post<MapBackgroundImage>(`${farm(farmId)}/backgrounds`, body, {
    onUploadProgress: (event) => {
      if (onProgress && event.total) onProgress(Math.round((event.loaded / event.total) * 100));
    },
  });
  return response.data;
}

export async function saveCalibration(farmId: string, backgroundId: string, calibration: MapBackgroundCalibration): Promise<MapBackgroundImage> {
  return (await axiosClient.put<MapBackgroundImage>(`${farm(farmId)}/backgrounds/${backgroundId}/calibration`, calibration)).data;
}

export async function restoreBackground(farmId: string, backgroundId: string): Promise<MapBackgroundImage> {
  return (await axiosClient.post<MapBackgroundImage>(`${farm(farmId)}/backgrounds/${backgroundId}/restore`)).data;
}

/** The WebP itself (private: fetched with the session; cached by the browser for a year). */
export async function fetchBackgroundImage(url: string): Promise<Blob> {
  return (await axiosClient.get<Blob>(url, { responseType: "blob" })).data;
}
