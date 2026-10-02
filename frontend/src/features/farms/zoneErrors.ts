import axios from "axios";
import type { TFunction } from "i18next";

/** The camera uses listed by the backend, in the user's language (« watched zone »: a camera
 * watches the zone). */
export function cameraUsesText(uses: string, t: TFunction): string {
  return uses.split("watched zone").join(t("farmDetail.watchedZone"));
}

/** Why a zone could not be deleted, for the farmer. The backend says « Zone used by
 * camera drawing(s): Porte nord (Entrée), … » when a camera's line or place uses it. */
export function zoneDeleteMessage(error: unknown, t: TFunction): string {
  if (axios.isAxiosError(error) && error.response) {
    const status = error.response.status;
    const detail = String(error.response.data?.detail ?? "");
    if (status === 409 && detail.includes("camera drawing")) {
      return t("farmDetail.zoneUsedByLines", { lines: cameraUsesText(detail.split(": ").slice(1).join(": "), t) });
    }
    if (status === 409 && detail.includes("holds sector")) {
      return t("farmDetail.zoneHoldsSectors", { sectors: detail.split(": ").slice(1).join(": ").split(";")[0] });
    }
    if (status === 503) return t("farmDetail.zoneCameraServiceDown");
    if (status === 422) return t("farmDetail.zoneDeleteError");
  }
  return t("farmDetail.zoneDeleteFailed");
}
