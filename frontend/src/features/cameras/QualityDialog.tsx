import {
  Alert,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { getCameraQuality, setCameraQuality, type Camera } from "../../api/camerasApi";

const KEEP = "keep"; // the camera's own setting

/** Choose the picture size of a camera (owner and administrator). An IP Webcam phone is
 * changed at once; the reading for the analysis then restarts by itself. */
export function QualityDialog({ farmId, camera, onClose }: { farmId: string; camera: Camera; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const quality = useQuery({
    queryKey: ["camera-quality", camera.id],
    queryFn: () => getCameraQuality(farmId, camera.id),
    retry: false,
  });
  const [choice, setChoice] = useState(KEEP);
  useEffect(() => {
    if (quality.data) setChoice(quality.data.resolution ?? KEEP);
  }, [quality.data]);
  const save = useMutation({
    mutationFn: () => setCameraQuality(farmId, camera.id, choice === KEEP ? null : choice),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["cameras", farmId] });
      void queryClient.invalidateQueries({ queryKey: ["camera-quality", camera.id] });
    },
  });
  const refusal = axios.isAxiosError(save.error) ? String(save.error.response?.data?.detail ?? "") : "";
  const data = quality.data;

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>{t("cameras.quality.title", { name: camera.nom })}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          <Typography color="text.secondary">{t("cameras.quality.help")}</Typography>
          {quality.isPending ? <CircularProgress size={28} aria-label={t("cameras.quality.loading")} /> : null}
          {quality.isError ? <Alert severity="error">{t("cameras.quality.loadError")}</Alert> : null}
          {data ? (
            <Typography>
              {t("cameras.quality.current", { size: data.current ?? t("cameras.quality.unknown") })}
            </Typography>
          ) : null}
          {data && !data.remote ? <Alert severity="info">{t("cameras.quality.notRemote")}</Alert> : null}
          {data?.remote ? (
            <RadioGroup value={choice} onChange={(event) => setChoice(event.target.value)} aria-label={t("cameras.quality.choose")}>
              {data.available.map((size) => (
                <FormControlLabel
                  key={size}
                  value={size}
                  control={<Radio />}
                  sx={{ minHeight: 44 }}
                  label={
                    <Stack direction="row" spacing={1} alignItems="center">
                      <span>{size.replace("x", " × ")}</span>
                      {size === data.recommended ? <Chip size="small" color="success" label={t("cameras.quality.recommended")} /> : null}
                    </Stack>
                  }
                />
              ))}
              <FormControlLabel value={KEEP} control={<Radio />} sx={{ minHeight: 44 }} label={t("cameras.quality.keep")} />
            </RadioGroup>
          ) : null}
          {save.isSuccess ? <Alert severity="success">{t("cameras.quality.saved")}</Alert> : null}
          {save.isError ? <Alert severity="error">{refusal || t("cameras.quality.saveError")}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={save.isPending} sx={{ minHeight: 44 }}>{t("cameras.quality.close")}</Button>
        {data?.remote ? (
          <Button
            variant="contained"
            onClick={() => save.mutate()}
            disabled={save.isPending || choice === (data.resolution ?? KEEP)}
            sx={{ minHeight: 44 }}
          >
            {save.isPending ? <CircularProgress size={18} /> : t("cameras.quality.apply")}
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
}
