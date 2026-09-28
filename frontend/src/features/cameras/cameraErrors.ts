import axios from "axios";
import { useTranslation } from "react-i18next";

/** The camera service already answers in French for the rules (name taken, sector…);
 * the rest (network, rights, limits) is translated here. */
export function useCameraError() {
  const { t, i18n } = useTranslation();
  return (error: unknown): string => {
    if (axios.isAxiosError(error)) {
      if (!error.response) return t("cameras.errors.network");
      const status = error.response.status;
      const detail = error.response.data?.detail;
      if (status === 403) return t("cameras.errors.forbidden");
      if (status === 429) return t("cameras.errors.tooMany");
      if (typeof detail === "string" && i18n.language.startsWith("fr") && [409, 422, 503].includes(status)) return detail;
      if (status === 409) return t("cameras.errors.nameTaken");
      if (status === 422) return typeof detail === "string" ? detail : t("cameras.errors.invalid");
      if (status === 503) return t("cameras.errors.unavailable");
    }
    return t("cameras.errors.generic");
  };
}
