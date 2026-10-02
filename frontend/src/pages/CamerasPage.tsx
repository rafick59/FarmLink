import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DrawOutlinedIcon from "@mui/icons-material/DrawOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import HighQualityOutlinedIcon from "@mui/icons-material/HighQualityOutlined";
import HistoryIcon from "@mui/icons-material/History";
import NetworkCheckIcon from "@mui/icons-material/NetworkCheck";
import PlayCircleOutlineIcon from "@mui/icons-material/PlayCircleOutline";
import PowerSettingsNewIcon from "@mui/icons-material/PowerSettingsNew";
import SensorsIcon from "@mui/icons-material/Sensors";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import WifiOffIcon from "@mui/icons-material/WifiOff";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Link,
  MenuItem,
  Paper,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useSearchParams } from "react-router-dom";

import { getMyFarms } from "../api/calendarApi";
import {
  deleteCamera,
  getCameraAccess,
  getCameraSectors,
  getCameras,
  setCameraAnalysis,
  setCameraEnabled,
  testCamera,
  type Camera,
} from "../api/camerasApi";
import { getFarmZones } from "../api/farmApi";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { QualityDialog } from "../features/cameras/QualityDialog";
import { CameraAuditDialog } from "../features/cameras/CameraAuditDialog";
import { CameraDialog } from "../features/cameras/CameraDialog";
import { CameraLive } from "../features/cameras/CameraLive";
import { DrawingEditor } from "../features/cameras/drawing/DrawingEditor";
import { CameraSnapshot, CameraStatusChip } from "../features/cameras/CameraParts";
import { useCameraError } from "../features/cameras/cameraErrors";
import { visibleCameras } from "../features/cameras/cameraModel";
import { useOnline } from "../features/documents/documentHelpers";
import { SearchField } from "../features/search/SearchField";
import { matchesSearch } from "../features/search/searchText";
import { useFormatters } from "../i18n/format";

/** « Caméras » : the farm's cameras by sector; the owner and the administrator manage them. */
export function CamerasPage() {
  const { t } = useTranslation();
  const { formatDateTime } = useFormatters();
  const online = useOnline();
  const errorText = useCameraError();
  const queryClient = useQueryClient();
  // Opened from a farm's map (?ferme=…): that farm first.
  const [searchParams] = useSearchParams();
  const [farmId, setFarmId] = useState(() => searchParams.get("ferme") ?? "");
  const [sectorId, setSectorId] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Camera | null | undefined>(undefined); // undefined = closed
  const [removing, setRemoving] = useState<Camera | null>(null);
  const [journal, setJournal] = useState<Camera | null>(null);
  const [qualityOf, setQualityOf] = useState<Camera | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // The camera watched live (one at a time: the farm WiFi carries one video per viewer).
  const [live, setLive] = useState<string | null>(null);
  const closeLive = useCallback(() => setLive(null), []);
  // The camera whose places and lines are being drawn on its image.
  const [drawing, setDrawing] = useState<Camera | null>(null);

  const farms = useQuery({ queryKey: ["me", "farms"], queryFn: getMyFarms });
  useEffect(() => {
    if (!farmId && farms.data?.length) setFarmId(farms.data[0].farm_id);
  }, [farmId, farms.data]);

  const access = useQuery({ queryKey: ["camera-access", farmId], queryFn: () => getCameraAccess(farmId), enabled: Boolean(farmId) });
  const sectors = useQuery({ queryKey: ["camera-sectors", farmId], queryFn: () => getCameraSectors(farmId), enabled: Boolean(farmId) });
  // Refreshed every 15 s: the reading state changes on its own (reader).
  const cameras = useQuery({ queryKey: ["cameras", farmId], queryFn: () => getCameras(farmId), enabled: Boolean(farmId), refetchInterval: 15_000 });
  const canManage = Boolean(access.data?.can_manage);
  const sectorName = useMemo(() => new Map((sectors.data ?? []).map((sector) => [sector.id, sector.name])), [sectors.data]);
  // The farm's map zones (FarmLink): the one each camera watches.
  const zones = useQuery({ queryKey: ["farm-zones", farmId], queryFn: () => getFarmZones(farmId), enabled: Boolean(farmId) });
  const zoneName = useMemo(() => new Map((zones.data ?? []).map((zone) => [zone.id, zone.name])), [zones.data]);
  const shown = visibleCameras(cameras.data ?? [], sectorId, query, matchesSearch);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["cameras", farmId] });
    void queryClient.invalidateQueries({ queryKey: ["camera-sectors", farmId] });
  };
  const failed = (error: unknown) => setMessage({ ok: false, text: errorText(error) });
  const retest = useMutation({
    mutationFn: (camera: Camera) => testCamera(farmId, camera.id),
    onSuccess: ({ test }) => {
      setMessage({ ok: test.ok, text: test.ok ? t("cameras.testOk") : test.error ?? t("cameras.errors.generic") });
      refresh();
    },
    onError: failed,
  });
  const toggle = useMutation({
    mutationFn: (camera: Camera) => setCameraEnabled(farmId, camera.id, !camera.enabled),
    onSuccess: refresh,
    onError: failed,
  });
  const analysis = useMutation({
    mutationFn: (camera: Camera) => setCameraAnalysis(farmId, camera.id, !camera.analysis_enabled),
    onSuccess: refresh,
    onError: failed,
  });
  const remove = useMutation({
    mutationFn: (camera: Camera) => deleteCamera(farmId, camera.id),
    onSuccess: () => {
      setRemoving(null);
      refresh();
    },
    onError: (error) => {
      setRemoving(null);
      failed(error);
    },
  });

  const serviceDown = [access, sectors, cameras].some((item) => item.isError);
  const noSector = sectors.isSuccess && sectors.data.length === 0;

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={2.5}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="space-between" alignItems={{ sm: "center" }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <VideocamOutlinedIcon color="primary" />
              <Typography variant="h4" component="h1">{t("cameras.title")}</Typography>
            </Stack>
            <Typography color="text.secondary" sx={{ mt: 1 }}>{canManage ? t("cameras.subtitleManage") : t("cameras.subtitleView")}</Typography>
          </Box>
          {canManage && !noSector ? (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)} sx={{ minHeight: 48, flexShrink: 0 }}>
              {t("cameras.add")}
            </Button>
          ) : null}
        </Stack>

        {!online ? <Alert severity="info" icon={<WifiOffIcon />}>{t("cameras.offline")}</Alert> : null}
        {serviceDown ? (
          <Alert severity="error" action={<Button color="inherit" onClick={() => [access, sectors, cameras].forEach((item) => void item.refetch())}>{t("cameras.retry")}</Button>}>
            {t("cameras.serviceDown")}
          </Alert>
        ) : null}
        {noSector ? (
          <Alert severity="info">
            {t("cameras.noSector")}{" "}
            <Link component={RouterLink} to={`/farms/${farmId}`}>{t("cameras.goToFarm")}</Link>
          </Alert>
        ) : null}

        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }}>
          {(farms.data?.length ?? 0) > 1 ? (
            <TextField select label={t("common.farm")} value={farmId} onChange={(event) => { setFarmId(event.target.value); setSectorId(""); }} sx={{ minWidth: 220 }}>
              {(farms.data ?? []).map((farm) => <MenuItem key={farm.farm_id} value={farm.farm_id}>{farm.name}</MenuItem>)}
            </TextField>
          ) : null}
          <Box sx={{ flexGrow: 1 }}>
            <SearchField value={query} onChange={setQuery} placeholder={t("cameras.searchPlaceholder")} />
          </Box>
        </Stack>
        {(sectors.data?.length ?? 0) > 0 ? (
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" role="group" aria-label={t("cameras.sectorFilter")}>
            <Chip label={`${t("cameras.allSectors")} (${cameras.data?.length ?? 0})`} color={sectorId ? "default" : "primary"} onClick={() => setSectorId("")} sx={{ minHeight: 40 }} />
            {(sectors.data ?? []).map((sector) => (
              <Chip key={sector.id} label={`${sector.name} (${sector.camera_count})`} color={sectorId === sector.id ? "primary" : "default"} onClick={() => setSectorId(sector.id)} sx={{ minHeight: 40 }} />
            ))}
          </Stack>
        ) : null}

        {cameras.isPending && farmId && !serviceDown ? (
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(3, 1fr)" } }}>
            {[0, 1, 2].map((index) => <Skeleton key={index} variant="rounded" height={320} />)}
          </Box>
        ) : null}
        {cameras.isSuccess && shown.length === 0 && !noSector ? (
          <Box sx={{ py: 6, textAlign: "center" }}>
            <VideocamOutlinedIcon sx={{ fontSize: 48, color: "text.secondary" }} />
            <Typography color="text.secondary" sx={{ mt: 1 }}>{query ? t("search.noResult", { query }) : t("cameras.empty")}</Typography>
          </Box>
        ) : null}

        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(3, 1fr)" } }}>
          {shown.map((camera) => {
            const busy = [retest, toggle, analysis].some((mutation) => mutation.isPending && mutation.variables?.id === camera.id);
            const canAnalyse = camera.statut === "ok";
            const canWatch = camera.enabled && camera.statut === "ok" && online;
            const watching = live === camera.id && canWatch;
            return (
              <Paper key={camera.id} variant="outlined" sx={{ p: 2, opacity: camera.enabled ? 1 : 0.8 }}>
                <Stack spacing={1.25}>
                  {watching ? (
                    <CameraLive farmId={farmId} cameraId={camera.id} onClose={closeLive} />
                  ) : (
                    <CameraSnapshot farmId={farmId} cameraId={camera.id} available={camera.has_snapshot} version={camera.version} />
                  )}
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="h6" component="h2" sx={{ overflowWrap: "anywhere" }}>{camera.nom}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {[sectorName.get(camera.sector_id), camera.zone_id && zoneName.get(camera.zone_id) ? t("cameras.zoneLabel", { name: zoneName.get(camera.zone_id) }) : null, camera.emplacement].filter(Boolean).join(" · ")}
                      </Typography>
                    </Box>
                    <CameraStatusChip status={camera.statut} />
                  </Stack>
                  <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                    <Chip size="small" variant="outlined" icon={<VisibilityOutlinedIcon />} label={camera.analysis_enabled ? t("cameras.analysisOn") : t("cameras.analysisOff")} color={camera.analysis_enabled ? "success" : "default"} />
                    {camera.analysis_enabled ? (
                      <Chip
                        size="small"
                        icon={<SensorsIcon />}
                        color={camera.reading?.state === "reading" ? "success" : camera.reading?.state === "reconnecting" ? "warning" : "default"}
                        label={
                          camera.reading?.state === "reading"
                            ? t("cameras.reading.on", { fps: camera.reading.fps ?? 1, width: camera.reading.width ?? "" })
                            : camera.reading?.state === "reconnecting"
                              ? t("cameras.reading.reconnecting")
                              : camera.reading?.state === "starting"
                                ? t("cameras.reading.starting")
                                : t("cameras.reading.none")
                        }
                      />
                    ) : null}
                    {camera.flux_info?.resolution ? <Chip size="small" variant="outlined" label={`${camera.flux_info.codec?.toUpperCase() ?? ""} ${camera.flux_info.resolution}`} /> : null}
                    {camera.resolution ? <Chip size="small" variant="outlined" icon={<HighQualityOutlinedIcon />} label={t("cameras.quality.chip", { size: camera.resolution })} /> : null}
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    {camera.last_test_at ? t("cameras.lastTest", { when: formatDateTime(camera.last_test_at) }) : t("cameras.neverTested")}
                  </Typography>
                  {camera.analysis_enabled && camera.reading?.state === "reconnecting" && camera.reading.error ? (
                    <Alert severity="warning" sx={{ py: 0 }}>{camera.reading.error}</Alert>
                  ) : null}
                  {camera.statut === "erreur" && camera.last_error ? <Alert severity="error" sx={{ py: 0 }}>{camera.last_error}</Alert> : null}
                  <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
                    {canWatch && !watching ? (
                      <Button size="small" variant="contained" startIcon={<PlayCircleOutlineIcon />} onClick={() => setLive(camera.id)} sx={{ minHeight: 44 }}>
                        {t("cameras.live.watch")}
                      </Button>
                    ) : null}
                    {canManage ? (
                      <>
                        <Button size="small" startIcon={busy && retest.isPending ? <CircularProgress size={16} /> : <NetworkCheckIcon />} onClick={() => retest.mutate(camera)} disabled={busy} sx={{ minHeight: 44 }}>
                          {t("cameras.retest")}
                        </Button>
                        <Tooltip title={canAnalyse || camera.analysis_enabled ? "" : t("cameras.analysisNeedsOk")}>
                          <span>
                            <Button size="small" startIcon={<VisibilityOutlinedIcon />} onClick={() => analysis.mutate(camera)} disabled={busy || (!canAnalyse && !camera.analysis_enabled)} sx={{ minHeight: 44 }}>
                              {camera.analysis_enabled ? t("cameras.stopAnalysis") : t("cameras.startAnalysis")}
                            </Button>
                          </span>
                        </Tooltip>
                        <Button size="small" startIcon={<DrawOutlinedIcon />} onClick={() => setDrawing(camera)} disabled={busy || !online} sx={{ minHeight: 44 }}>
                          {t("cameras.drawing.open")}
                        </Button>
                        <Button size="small" startIcon={<HighQualityOutlinedIcon />} onClick={() => setQualityOf(camera)} disabled={busy} sx={{ minHeight: 44 }}>
                          {t("cameras.quality.button")}
                        </Button>
                        <Button size="small" startIcon={<EditOutlinedIcon />} onClick={() => setEditing(camera)} disabled={busy} sx={{ minHeight: 44 }}>
                          {t("cameras.edit")}
                        </Button>
                        <Button size="small" startIcon={<PowerSettingsNewIcon />} onClick={() => toggle.mutate(camera)} disabled={busy} sx={{ minHeight: 44 }}>
                          {camera.enabled ? t("cameras.disable") : t("cameras.enable")}
                        </Button>
                      </>
                    ) : null}
                    <Button size="small" startIcon={<HistoryIcon />} onClick={() => setJournal(camera)} sx={{ minHeight: 44 }}>
                      {t("cameras.journal")}
                    </Button>
                    {canManage ? (
                      <Button size="small" color="error" startIcon={<DeleteOutlineIcon />} onClick={() => setRemoving(camera)} disabled={busy} sx={{ minHeight: 44 }}>
                        {t("cameras.delete")}
                      </Button>
                    ) : null}
                  </Stack>
                </Stack>
              </Paper>
            );
          })}
        </Box>
      </Stack>

      <CameraDialog
        open={editing !== undefined}
        farmId={farmId}
        sectors={sectors.data ?? []}
        zones={zones.data ?? []}
        camera={editing ?? null}
        defaultSector={sectorId}
        onClose={() => setEditing(undefined)}
      />
      {drawing ? <DrawingEditor farmId={farmId} camera={drawing} onClose={() => setDrawing(null)} /> : null}
      <CameraAuditDialog farmId={farmId} camera={journal} onClose={() => setJournal(null)} />
      {qualityOf ? <QualityDialog farmId={farmId} camera={qualityOf} onClose={() => setQualityOf(null)} /> : null}
      <ConfirmDialog
        open={Boolean(removing)}
        title={t("cameras.deleteTitle")}
        message={t("cameras.deleteMessage", { name: removing?.nom ?? "" })}
        confirmLabel={t("cameras.delete")}
        cancelLabel={t("cameras.cancel")}
        destructive
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => setRemoving(null)}
      />
      <Snackbar open={Boolean(message)} autoHideDuration={8000} onClose={() => setMessage(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        {message ? <Alert severity={message.ok ? "success" : "error"} onClose={() => setMessage(null)}>{message.text}</Alert> : undefined}
      </Snackbar>
    </Container>
  );
}
