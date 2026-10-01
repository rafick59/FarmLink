import { Box, Chip, CircularProgress } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { getLiveTicket, liveBaseUrl } from "../../../api/camerasApi";
import { LiveRefused, openWhep, type WhepSession } from "../whep";

type State = "connecting" | "live" | "failed";

/**
 * The live video under the drawings, stretched exactly on the image's frame (the drawings are
 * in proportions of the image: the fixed camera sends the same framing).
 */
export function LiveUnderlay({ farmId, cameraId }: { farmId: string; cameraId: string }) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<State>("connecting");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let session: WhepSession | null = null;
    let cancelled = false;
    (async () => {
      try {
        const ticket = await getLiveTicket(farmId, cameraId);
        const opened = await openWhep(`${liveBaseUrl()}${ticket.whep_path}?ticket=${encodeURIComponent(ticket.ticket)}`, {
          onTrack: (stream) => {
            if (cancelled || !video.current) return;
            video.current.srcObject = stream;
            void video.current.play().catch(() => undefined);
            setState("live");
          },
          onCut: () => {
            if (!cancelled) {
              setMessage(t("cameras.live.cut"));
              setState("failed");
            }
          },
        });
        if (cancelled) opened.close();
        else session = opened;
      } catch (error) {
        if (cancelled) return;
        setMessage(error instanceof LiveRefused ? t("cameras.live.refused") : t("cameras.live.unavailable"));
        setState("failed");
      }
    })();
    return () => {
      cancelled = true;
      session?.close();
    };
  }, [farmId, cameraId, t]);

  return (
    <Box sx={{ position: "absolute", inset: 0, bgcolor: "common.black" }}>
      <Box component="video" ref={video} muted autoPlay playsInline aria-label={t("cameras.live.videoLabel")} sx={{ width: "100%", height: "100%", objectFit: "fill", display: "block" }} />
      <Box sx={{ position: "absolute", top: 8, insetInlineEnd: 8 }}>
        {state === "connecting" ? <Chip size="small" icon={<CircularProgress size={14} />} label={t("cameras.live.connecting")} /> : null}
        {state === "live" ? <Chip size="small" color="error" label={t("cameras.live.on")} /> : null}
        {state === "failed" ? <Chip size="small" color="warning" label={message} /> : null}
      </Box>
    </Box>
  );
}
