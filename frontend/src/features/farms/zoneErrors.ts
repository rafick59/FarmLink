import axios from "axios";
import type { TFunction } from "i18next";

/** Why a zone could not be deleted, for the farmer. The backend says « Zone used by
 * crossing line(s): Porte nord (Entrée), … » when a camera's line goes from or to it. */
export function zoneDeleteMessage(error: unknown, t: TFunction): string {
  if (axios.isAxiosError(error) && error.response) {
    const status = error.response.status;
    const detail = String(error.response.data?.detail ?? "");
    if (status === 409 && detail.includes("crossing line")) {
      return t("farmDetail.zoneUsedByLines", { lines: detail.split(": ").slice(1).join(": ") });
    }
    if (status === 503) return t("farmDetail.zoneCameraServiceDown");
    if (status === 422) return t("farmDetail.zoneDeleteError");
  }
  return t("farmDetail.zoneDeleteFailed");
}
