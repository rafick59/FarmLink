import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import PowerSettingsNewIcon from "@mui/icons-material/PowerSettingsNew";
import VideocamOffOutlinedIcon from "@mui/icons-material/VideocamOffOutlined";
import { Box, Chip, CircularProgress } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { fetchCameraSnapshot, type CameraStatus } from "../../api/camerasApi";
import { STATUS_TONE } from "./cameraModel";

const STATUS_ICON: Record<CameraStatus, ReactElement> = {
  ok: <CheckCircleOutlineIcon />,
  brouillon: <HelpOutlineIcon />,
  erreur: <ErrorOutlineIcon />,
  desactivee: <PowerSettingsNewIcon />,
};

/** The camera's state: colour + icon + label, as every state in the app. */
export function CameraStatusChip({ status }: { status: CameraStatus }) {
  const { t } = useTranslation();
  return <Chip size="small" color={STATUS_TONE[status]} icon={STATUS_ICON[status]} label={t(`cameras.status.${status}`)} />;
}

/** The last picture of the stream (private: fetched with the session), or a placeholder. */
export function CameraSnapshot({ farmId, cameraId, available, version }: { farmId: string; cameraId: string; available: boolean; version: number }) {
  const { t } = useTranslation();
  const picture = useQuery({
    queryKey: ["camera-snapshot", cameraId, version],
    queryFn: () => fetchCameraSnapshot(farmId, cameraId),
    enabled: available,
    staleTime: 60_000,
  });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!picture.data) return undefined;
    const objectUrl = URL.createObjectURL(picture.data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [picture.data]);

  return (
    <Box
      sx={{
        aspectRatio: "16 / 9",
        width: "100%",
        bgcolor: "action.hover",
        borderRadius: 1.5,
        overflow: "hidden",
        display: "grid",
        placeItems: "center",
      }}
    >
      {available && picture.isPending ? <CircularProgress size={24} /> : null}
      {url ? <Box component="img" src={url} alt={t("cameras.snapshotAlt")} sx={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
      {!available || picture.isError ? (
        <Box sx={{ textAlign: "center", color: "text.secondary", p: 1 }}>
          <VideocamOffOutlinedIcon aria-hidden />
          <Box sx={{ fontSize: "0.875rem" }}>{t("cameras.noSnapshot")}</Box>
        </Box>
      ) : null}
    </Box>
  );
}
