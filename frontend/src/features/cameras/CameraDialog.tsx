import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import NetworkCheckIcon from "@mui/icons-material/NetworkCheck";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  createCamera,
  testStreamSettings,
  updateCamera,
  type Camera,
  type CameraSector,
  type StreamTestResult,
} from "../../api/camerasApi";
import type { FarmZone } from "../../types/operations";
import { useCameraError } from "./cameraErrors";
import { emptyForm, formOf, formProblem, payloadOf, type CameraForm } from "./cameraModel";

type CameraDialogProps = {
  open: boolean;
  farmId: string;
  sectors: CameraSector[];
  /** The farm's map zones: the one the camera watches is chosen among them. */
  zones: FarmZone[];
  camera: Camera | null; // null = new camera
  defaultSector: string;
  onClose: () => void;
};

/** Add or change a camera; « Tester le flux » tries the typed settings before saving. */
export function CameraDialog({ open, farmId, sectors, zones, camera, defaultSector, onClose }: CameraDialogProps) {
  const { t } = useTranslation();
  const tx = t as unknown as (key: string) => string;
  const errorText = useCameraError();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("sm"));
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CameraForm>(emptyForm());
  const [result, setResult] = useState<StreamTestResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(camera ? formOf(camera) : emptyForm(defaultSector || sectors[0]?.id || ""));
    setResult(null);
  }, [open, camera, defaultSector, sectors]);

  // A camera watching a zone that has a sector is in that sector (FarmLink decides it).
  const watchedZone = zones.find((zone) => zone.id === form.zone_id);
  const zoneSector = watchedZone?.sector_id ?? null;
  const set = (key: keyof CameraForm) => (event: { target: { value: string } }) => {
    const value = event.target.value;
    setForm((current) => {
      const next = { ...current, [key]: value };
      const sector = key === "zone_id" ? zones.find((zone) => zone.id === value)?.sector_id : null;
      return sector ? { ...next, sector_id: sector } : next;
    });
    if (key.startsWith("rtsp") || key === "transport") setResult(null); // the test no longer applies
  };

  const test = useMutation({
    mutationFn: () => {
      const payload = payloadOf(form);
      return testStreamSettings(farmId, {
        rtsp_host: payload.rtsp_host,
        rtsp_port: payload.rtsp_port,
        rtsp_path: payload.rtsp_path,
        rtsp_username: payload.rtsp_username,
        rtsp_password: payload.rtsp_password,
        clear_password: payload.clear_password,
        transport: payload.transport,
        camera_id: camera?.id,
      });
    },
    onSuccess: setResult,
  });
  const save = useMutation({
    mutationFn: () => (camera ? updateCamera(farmId, camera.id, payloadOf(form)) : createCamera(farmId, payloadOf(form))),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["cameras", farmId] });
      void queryClient.invalidateQueries({ queryKey: ["camera-sectors", farmId] });
      onClose();
    },
  });

  const saveProblem = formProblem(form, true);
  const testProblem = formProblem(form, false);
  const busy = test.isPending || save.isPending;
  const field = (key: keyof CameraForm, extra: Record<string, unknown> = {}) => (
    <TextField label={tx(`cameras.fields.${key}`)} value={form[key] as string} onChange={set(key)} fullWidth {...extra} />
  );

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" fullScreen={phone}>
      <DialogTitle>{camera ? t("cameras.editTitle") : t("cameras.newTitle")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {field("sector_id", {
            select: true,
            required: true,
            disabled: Boolean(zoneSector),
            helperText: zoneSector && watchedZone ? t("cameras.help.sectorFromZone", { zone: watchedZone.name }) : undefined,
            children: sectors.map((sector) => (
              <MenuItem key={sector.id} value={sector.id}>{sector.name}</MenuItem>
            )),
          })}
          {field("zone_id", {
            select: true,
            helperText: t("cameras.help.zone"),
            children: [
              <MenuItem key="" value=""><em>{t("cameras.noZone")}</em></MenuItem>,
              ...zones.map((zone) => <MenuItem key={zone.id} value={zone.id}>{zone.name}</MenuItem>),
            ],
          })}
          {field("nom", { required: true, inputProps: { maxLength: 120 } })}
          <Stack direction="row" spacing={2}>{field("marque")}{field("modele")}</Stack>
          {field("emplacement", { helperText: t("cameras.help.emplacement") })}

          <Typography fontWeight={700} sx={{ pt: 1 }}>{t("cameras.connection")}</Typography>
          <Stack direction="row" spacing={2}>
            {field("rtsp_host", { required: true, helperText: t("cameras.help.host"), inputProps: { dir: "ltr", inputMode: "url" } })}
            <Box sx={{ width: 120, flexShrink: 0 }}>{field("rtsp_port", { type: "number", inputProps: { min: 1, max: 65535, dir: "ltr" } })}</Box>
          </Stack>
          {field("rtsp_path", { helperText: t("cameras.help.path"), inputProps: { dir: "ltr" } })}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            {field("rtsp_username", { autoComplete: "off", inputProps: { dir: "ltr" } })}
            {field("rtsp_password", {
              type: "password",
              autoComplete: "new-password",
              placeholder: camera?.has_password ? t("cameras.help.passwordKept") : "",
              inputProps: { dir: "ltr" },
            })}
          </Stack>
          {camera?.has_password ? (
            <FormControlLabel
              control={<Checkbox checked={form.clear_password} onChange={(event) => setForm((current) => ({ ...current, clear_password: event.target.checked }))} />}
              label={t("cameras.clearPassword")}
            />
          ) : null}
          {field("transport", {
            select: true,
            children: [
              <MenuItem key="tcp" value="tcp">{t("cameras.transport.tcp")}</MenuItem>,
              <MenuItem key="udp" value="udp">{t("cameras.transport.udp")}</MenuItem>,
            ],
          })}

          <Box>
            <Button
              variant="outlined"
              startIcon={test.isPending ? <CircularProgress size={18} /> : <NetworkCheckIcon />}
              onClick={() => test.mutate()}
              disabled={Boolean(testProblem) || busy}
              sx={{ minHeight: 44 }}
            >
              {test.isPending ? t("cameras.testing") : t("cameras.testStream")}
            </Button>
          </Box>
          {test.isError ? <Alert severity="error">{errorText(test.error)}</Alert> : null}
          {result ? (
            <Alert severity={result.ok ? "success" : "error"} icon={result.ok ? <CheckCircleOutlineIcon /> : <ErrorOutlineIcon />}>
              {result.ok ? (
                <Stack spacing={1}>
                  <Typography fontWeight={700}>{t("cameras.testOk")}</Typography>
                  <Typography variant="body2" dir="ltr">
                    {[result.codec?.toUpperCase(), result.resolution, result.fps ? `${result.fps} ${t("cameras.fps")}` : null].filter(Boolean).join(" · ")}
                  </Typography>
                  {result.snapshot ? <Box component="img" src={result.snapshot} alt={t("cameras.snapshotAlt")} sx={{ width: "100%", maxWidth: 360, borderRadius: 1 }} /> : null}
                </Stack>
              ) : (
                result.error
              )}
            </Alert>
          ) : null}
          {save.isError ? <Alert severity="error">{errorText(save.error)}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1, flexWrap: "wrap" }}>
        {saveProblem ? <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>{tx(saveProblem)}</Typography> : null}
        <Button onClick={onClose} disabled={busy}>{t("cameras.cancel")}</Button>
        <Button variant="contained" onClick={() => save.mutate()} disabled={Boolean(saveProblem) || busy} sx={{ minHeight: 44 }}>
          {t("cameras.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
