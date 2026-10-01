import PlaceOutlinedIcon from "@mui/icons-material/PlaceOutlined";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import { Alert, Box, Button, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { updateCamera, type Camera } from "../../api/camerasApi";
import type { FarmZone } from "../../types/operations";
import { CameraStatusChip } from "./CameraParts";

type Props = {
  farmId: string;
  cameras: Camera[] | undefined;
  zones: FarmZone[];
  canManage: boolean;
  /** The camera service did not answer: nothing can be shown. */
  unavailable: boolean;
  placingId: string | null;
  onPlace: (cameraId: string | null) => void;
  onRemove: (cameraId: string) => void;
  selectedId: string | null;
  onSelect: (cameraId: string) => void;
  busy: boolean;
  error: string;
};

/** The farm's cameras: the zone each one watches, and its place on the map above. */
export function FarmCamerasPanel({ farmId, cameras, zones, canManage, unavailable, placingId, onPlace, onRemove, selectedId, onSelect, busy, error }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const zoneMutation = useMutation({
    mutationFn: ({ camera, zoneId }: { camera: Camera; zoneId: string | null }) => updateCamera(farmId, camera.id, { zone_id: zoneId }),
    onSuccess: (fresh) => {
      queryClient.setQueryData<Camera[]>(["cameras", farmId], (list) => list?.map((item) => (item.id === fresh.id ? fresh : item)));
      // The zone may have moved the camera to its sector.
      void queryClient.invalidateQueries({ queryKey: ["camera-sectors", farmId] });
    },
  });
  const placing = cameras?.find((camera) => camera.id === placingId);

  if (unavailable) return <Alert severity="warning">{t("cameras.map.unavailable")}</Alert>;
  if (!cameras) return null;
  return <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
    <Stack spacing={1.5}>
      {canManage ? <Typography color="text.secondary">{t("cameras.map.help")}</Typography> : null}
      {placing ? <Alert severity="info" action={<Button color="inherit" onClick={() => onPlace(null)} sx={{ minHeight: 44 }}>{t("cameras.map.cancel")}</Button>}>{t("cameras.map.placing", { name: placing.nom })}</Alert> : null}
      {error || zoneMutation.isError ? <Alert severity="error">{error || t("cameras.map.saveError")}</Alert> : null}
      {cameras.length === 0 ? <Typography color="text.secondary">{t("cameras.map.none")}</Typography> : null}
      {cameras.map((camera) => {
        const zone = zones.find((candidate) => candidate.id === camera.zone_id);
        return <Stack key={camera.id} direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }} justifyContent="space-between" sx={{ py: 1.25, borderTop: 1, borderColor: "divider", bgcolor: selectedId === camera.id ? "action.selected" : undefined, px: 1, borderRadius: 1 }}>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
            <VideocamOutlinedIcon color="action" />
            <Box sx={{ minWidth: 0 }}>
              <Typography fontWeight={700} sx={{ overflowWrap: "anywhere" }}>{camera.nom}</Typography>
              <Typography variant="body2" color="text.secondary">{camera.placement ? t("cameras.map.placed") : t("cameras.map.notPlaced")}{!canManage ? ` · ${zone ? t("cameras.zoneLabel", { name: zone.name }) : t("cameras.noZone")}` : ""}</Typography>
            </Box>
            <CameraStatusChip status={camera.statut} />
          </Stack>
          {canManage ? <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
            <TextField select size="small" label={t("cameras.fields.zone_id")} value={camera.zone_id ?? ""} disabled={zoneMutation.isPending} onChange={(event) => zoneMutation.mutate({ camera, zoneId: event.target.value || null })} sx={{ minWidth: 200 }} SelectProps={{ SelectDisplayProps: { style: { minHeight: 28 } } }}>
              <MenuItem value=""><em>{t("cameras.noZone")}</em></MenuItem>
              {zones.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
            </TextField>
            <Button variant={placingId === camera.id ? "contained" : "outlined"} startIcon={<PlaceOutlinedIcon />} disabled={busy} onClick={() => { onPlace(placingId === camera.id ? null : camera.id); onSelect(camera.id); }} sx={{ minHeight: 44 }}>
              {camera.placement ? t("cameras.map.move") : t("cameras.map.place")}
            </Button>
            {camera.placement ? <Button color="error" disabled={busy} onClick={() => onRemove(camera.id)} sx={{ minHeight: 44 }}>{t("cameras.map.remove")}</Button> : null}
          </Stack> : null}
        </Stack>;
      })}
    </Stack>
  </Paper>;
}
