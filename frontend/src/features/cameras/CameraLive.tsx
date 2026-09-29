import FiberManualRecordIcon from "@mui/icons-material/FiberManualRecord";
import StopCircleOutlinedIcon from "@mui/icons-material/StopCircleOutlined";
import VideocamOffOutlinedIcon from "@mui/icons-material/VideocamOffOutlined";
import { Box, Button, Chip, CircularProgress, Stack } from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { getLiveTicket, liveBaseUrl } from "../../api/camerasApi";
import { useCameraError } from "./cameraErrors";
import { LiveRefused, openWhep, type WhepSession } from "./whep";

type LiveState = "connecting" | "live" | "cut" | "failed";

/**
 * The camera live (WebRTC through the gateway), in place of the preview.
 * Stops when closed, when the page is hidden (phone asleep, another tab) or on leaving.
 */
export function CameraLive({ farmId, cameraId, onClose }: { farmId: string; cameraId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const cameraError = useCameraError();
  // A new function at each render: kept aside so that the video is not restarted.
  const errorText = useRef(cameraError);
  useEffect(() => {
    errorText.current = cameraError;
  });
  const video = useRef<HTMLVideoElement>(null);
  const session = useRef<WhepSession | null>(null);
  const attempt = useRef(0);
  const [state, setState] = useState<LiveState>("connecting");
  const [message, setMessage] = useState("");

  const stop = useCallback(() => {
    attempt.current += 1; // an answer still on its way is ignored
    session.current?.close();
    session.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  const start = useCallback(async () => {
    stop();
    const mine = attempt.current;
    setState("connecting");
    setMessage("");
    let ticket;
    try {
      ticket = await getLiveTicket(farmId, cameraId);
    } catch (error) {
      if (mine !== attempt.current) return;
      setMessage(errorText.current(error));
      setState("failed");
      return;
    }
    const url = `${liveBaseUrl()}${ticket.whep_path}?ticket=${encodeURIComponent(ticket.ticket)}`;
    try {
      const opened = await openWhep(url, {
        onTrack: (stream) => {
          if (mine !== attempt.current || !video.current) return;
          video.current.srcObject = stream;
          void video.current.play().catch(() => undefined);
          setState("live");
        },
        onCut: () => {
          if (mine === attempt.current) setState("cut");
        },
      });
      if (mine !== attempt.current) {
        opened.close();
        return;
      }
      session.current = opened;
    } catch (error) {
      if (mine !== attempt.current) return;
      setMessage(error instanceof LiveRefused ? t("cameras.live.refused") : t("cameras.live.unavailable"));
      setState("failed");
    }
  }, [cameraId, farmId, stop, t]);

  useEffect(() => {
    void start();
    return stop;
  }, [start, stop]);

  // A hidden page does not keep the video (battery, farm WiFi): back to the preview.
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") onClose();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [onClose]);

  return (
    <Box
      sx={{
        position: "relative",
        aspectRatio: "16 / 9",
        width: "100%",
        bgcolor: "common.black",
        borderRadius: 1.5,
        overflow: "hidden",
        display: "grid",
        placeItems: "center",
      }}
    >
      <Box
        component="video"
        ref={video}
        muted
        autoPlay
        playsInline
        aria-label={t("cameras.live.videoLabel")}
        sx={{ width: "100%", height: "100%", objectFit: "contain", display: state === "live" ? "block" : "none" }}
      />
      {state === "connecting" ? (
        <Stack alignItems="center" spacing={1} sx={{ color: "common.white" }} role="status">
          <CircularProgress size={28} color="inherit" />
          <Box sx={{ fontSize: "1rem" }}>{t("cameras.live.connecting")}</Box>
        </Stack>
      ) : null}
      {state === "cut" || state === "failed" ? (
        <Stack alignItems="center" spacing={1.5} sx={{ color: "common.white", p: 2, textAlign: "center" }} role="alert">
          <VideocamOffOutlinedIcon aria-hidden />
          <Box sx={{ fontSize: "1rem" }}>{state === "cut" ? t("cameras.live.cut") : message}</Box>
          <Button variant="contained" onClick={() => void start()} sx={{ minHeight: 44 }}>
            {t("cameras.live.retry")}
          </Button>
        </Stack>
      ) : null}
      {state === "live" ? (
        <Chip
          size="small"
          color="error"
          icon={<FiberManualRecordIcon />}
          label={t("cameras.live.on")}
          sx={{ position: "absolute", top: 8, insetInlineStart: 8 }}
        />
      ) : null}
      <Button
        size="small"
        variant="contained"
        color="inherit"
        startIcon={<StopCircleOutlinedIcon />}
        onClick={onClose}
        sx={{ position: "absolute", bottom: 8, insetInlineEnd: 8, minHeight: 44, bgcolor: "background.paper" }}
      >
        {t("cameras.live.stop")}
      </Button>
    </Box>
  );
}
