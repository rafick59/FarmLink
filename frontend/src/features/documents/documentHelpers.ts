import axios from "axios";
import { useEffect, useState } from "react";

/** Server limit (MAX_UPLOAD_MB): checked early so a big photo is refused before sending it. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_FILES = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
export const MAX_SCAN_PHOTOS = 20;

type DocumentErrorKey =
  | "documents.errors.tooLarge"
  | "documents.errors.invalidType"
  | "documents.errors.forbidden"
  | "documents.errors.pdfUnavailable"
  | "documents.errors.network"
  | "documents.errors.generic";

/** Translation key of the message explaining why a document action failed. */
export function documentErrorKey(error: unknown): DocumentErrorKey {
  if (axios.isAxiosError(error)) {
    switch (error.response?.status) {
      case 413:
        return "documents.errors.tooLarge";
      case 415:
        return "documents.errors.invalidType";
      case 403:
        return "documents.errors.forbidden";
      case 503:
        return "documents.errors.pdfUnavailable";
      default:
        break;
    }
    if (!error.response) return "documents.errors.network";
  }
  return "documents.errors.generic";
}

/** True while the phone or computer reaches the network. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}
