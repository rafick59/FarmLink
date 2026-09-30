import CloseIcon from "@mui/icons-material/Close";
import HistoryIcon from "@mui/icons-material/History";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import OpenWithIcon from "@mui/icons-material/OpenWith";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  LinearProgress,
  Slider,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import type { TFunction } from "i18next";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { fetchBackgroundImage, getBackgroundVersions, type MapBackgroundImage } from "../../api/mapBackgroundApi";
import { useFormatters } from "../../i18n/format";
import { drawable } from "./calibration";
import type { FarmBackgroundState } from "./useFarmBackground";

const ACCEPT = ".jpg,.jpeg,.png,.webp,.tif,.tiff,image/jpeg,image/png,image/webp,image/tiff";

/** Why an image was refused, for the farmer. */
function uploadError(error: unknown, t: TFunction): string {
  if (axios.isAxiosError(error) && error.response) {
    const status = error.response.status;
    const detail = String(error.response.data?.detail ?? "");
    if (status === 413) return t("mapBackground.errors.tooBig", { size: detail.match(/\d+/)?.[0] ?? "25" });
    if (status === 415 && detail.includes("too many pixels")) return t("mapBackground.errors.tooManyPixels");
    if (status === 415 && detail.includes("damaged")) return t("mapBackground.errors.damaged");
    if (status === 415) return t("mapBackground.errors.type");
    if (status === 403) return t("mapBackground.errors.forbidden");
    if (status === 422) return t("mapBackground.errors.setting");
  }
  if (axios.isAxiosError(error) && !error.response) return t("mapBackground.errors.network");
  return t("mapBackground.errors.generic");
}

function Thumbnail({ image }: { image: MapBackgroundImage }) {
  const picture = useQuery({ queryKey: ["map-background-file", image.url], queryFn: () => fetchBackgroundImage(image.url), staleTime: Infinity });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!picture.data) return undefined;
    const objectUrl = URL.createObjectURL(picture.data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [picture.data]);
  return (
    <Box sx={{ width: 96, height: 64, flexShrink: 0, borderRadius: 1, overflow: "hidden", bgcolor: "action.hover", display: "grid", placeItems: "center" }}>
      {url ? <Box component="img" src={url} alt="" sx={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <CircularProgress size={18} />}
    </Box>
  );
}

function Versions({ farmId, state, onClose }: { farmId: string; state: FarmBackgroundState; onClose: () => void }) {
  const { t } = useTranslation();
  const { formatDateTime } = useFormatters();
  const versions = useQuery({ queryKey: ["map-background-versions", farmId], queryFn: () => getBackgroundVersions(farmId) });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pr: 7 }}>
        {t("mapBackground.versionsTitle")}
        <IconButton aria-label={t("mapBackground.close")} onClick={onClose} sx={{ position: "absolute", top: 8, insetInlineEnd: 8, width: 44, height: 44 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{t("mapBackground.versionsHelp")}</Typography>
        {versions.isLoading ? <CircularProgress size={24} /> : null}
        {versions.isError ? <Alert severity="error">{t("mapBackground.errors.generic")}</Alert> : null}
        <Stack spacing={1.5}>
          {(versions.data ?? []).map((version) => (
            <Stack key={version.id} direction="row" spacing={1.5} alignItems="center" sx={{ p: 1, border: 1, borderColor: "divider", borderRadius: 1.5 }}>
              <Thumbnail image={version} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography fontWeight={600}>{formatDateTime(version.created_at)}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {[version.created_by_name, `${version.width} × ${version.height}`, version.calibration ? t("mapBackground.set") : t("mapBackground.notSet")].filter(Boolean).join(" · ")}
                </Typography>
              </Box>
              {version.is_active ? (
                <Chip size="small" color="success" label={t("mapBackground.current")} />
              ) : (
                <Button variant="outlined" onClick={() => state.restore.mutate(version.id, { onSuccess: onClose })} disabled={state.restore.isPending} sx={{ minHeight: 44 }}>
                  {t("mapBackground.restore")}
                </Button>
              )}
            </Stack>
          ))}
        </Stack>
        {state.restore.isError ? <Alert severity="error" sx={{ mt: 2 }}>{uploadError(state.restore.error, t)}</Alert> : null}
      </DialogContent>
    </Dialog>
  );
}

/** Under the farm map: show or hide the farm's image; the owner sends it, sets it, restores it. */
export function FarmBackgroundPanel({ farmId, state, canEdit, online }: { farmId: string; state: FarmBackgroundState; canEdit: boolean; online: boolean }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [showVersions, setShowVersions] = useState(false);
  const image = state.image;
  const canSave = Boolean(state.corners && drawable(state.corners));

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
        <ImageOutlinedIcon color="primary" aria-hidden />
        <Typography variant="h6" component="h3" sx={{ flex: 1 }}>{t("mapBackground.title")}</Typography>
        {image && !state.editing ? (
          <FormControlLabel control={<Switch checked={state.visible} onChange={(event) => state.setVisible(event.target.checked)} />} label={t("mapBackground.show")} sx={{ minHeight: 44, mr: 0 }} />
        ) : null}
      </Stack>

      {state.active.isError ? <Alert severity="error">{t("mapBackground.errors.load")}</Alert> : null}
      {!image && !state.active.isLoading ? <Typography color="text.secondary">{canEdit ? t("mapBackground.noneOwner") : t("mapBackground.none")}</Typography> : null}
      {image && !image.calibration && !state.editing ? <Alert severity="info">{canEdit ? t("mapBackground.notSetOwner") : t("mapBackground.notSetViewer")}</Alert> : null}
      {image?.oblique ? <Alert severity="warning">{t("mapBackground.oblique", { pitch: Math.round(image.gimbal_pitch ?? 0) })}</Alert> : null}
      {state.editing && image?.exif_gps && !image.calibration ? <Alert severity="info">{t("mapBackground.gpsPlaced")}</Alert> : null}

      {state.editing ? (
        <Stack spacing={1.5} sx={{ p: 1.5, border: 1, borderColor: "primary.main", borderRadius: 1.5 }}>
          <Typography>{t("mapBackground.editHelp")}</Typography>
          <Typography variant="body2" color="text.secondary">{t("mapBackground.keyboardHelp")}</Typography>
          <Box sx={{ px: 1 }}>
            <Typography id="map-bg-opacity" variant="body2">{t("mapBackground.opacity", { value: Math.round(state.opacity * 100) })}</Typography>
            <Slider aria-labelledby="map-bg-opacity" min={0.1} max={1} step={0.05} value={state.opacity} onChange={(_, value) => state.setOpacity(value as number)} />
          </Box>
          {!canSave ? <Alert severity="warning">{t("mapBackground.crossed")}</Alert> : null}
          {state.save.isError ? <Alert severity="error">{uploadError(state.save.error, t)}</Alert> : null}
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Button variant="contained" startIcon={state.save.isPending ? <CircularProgress size={16} /> : <SaveOutlinedIcon />} onClick={() => state.save.mutate()} disabled={!canSave || state.save.isPending || !online} sx={{ minHeight: 44 }}>
              {t("mapBackground.save")}
            </Button>
            <Button variant="outlined" onClick={state.cancel} disabled={state.save.isPending} sx={{ minHeight: 44 }}>
              {t("mapBackground.cancel")}
            </Button>
          </Stack>
        </Stack>
      ) : null}

      {canEdit && !state.editing ? (
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <input ref={input} type="file" accept={ACCEPT} hidden onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) state.upload.mutate(file);
          }} />
          <Button variant="contained" startIcon={<UploadFileIcon />} onClick={() => input.current?.click()} disabled={state.upload.isPending || !online} sx={{ minHeight: 44 }}>
            {image ? t("mapBackground.replace") : t("mapBackground.upload")}
          </Button>
          {image ? (
            <Button variant="outlined" startIcon={<OpenWithIcon />} onClick={() => state.startEditing()} disabled={!online || state.loadingPicture} sx={{ minHeight: 44 }}>
              {t("mapBackground.adjust")}
            </Button>
          ) : null}
          {image ? (
            <Button variant="outlined" startIcon={<HistoryIcon />} onClick={() => setShowVersions(true)} disabled={!online} sx={{ minHeight: 44 }}>
              {t("mapBackground.versions")}
            </Button>
          ) : null}
        </Stack>
      ) : null}
      {state.upload.isPending ? (
        <Box>
          <Typography variant="body2">{t("mapBackground.uploading", { value: state.progress ?? 0 })}</Typography>
          <LinearProgress variant={state.progress === null || state.progress >= 100 ? "indeterminate" : "determinate"} value={state.progress ?? 0} />
        </Box>
      ) : null}
      {state.upload.isError ? <Alert severity="error">{uploadError(state.upload.error, t)}</Alert> : null}
      {canEdit ? <Typography variant="body2" color="text.secondary">{t("mapBackground.formats")}</Typography> : null}
      {showVersions ? <Versions farmId={farmId} state={state} onClose={() => setShowVersions(false)} /> : null}
    </Stack>
  );
}
