import BlockIcon from "@mui/icons-material/Block";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import CloudOffOutlinedIcon from "@mui/icons-material/CloudOffOutlined";
import ContactlessOutlinedIcon from "@mui/icons-material/ContactlessOutlined";
import SearchIcon from "@mui/icons-material/Search";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import {
  Alert,
  Box,
  Chip,
  FormControl,
  FormControlLabel,
  Grid,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { getCameras, setCameraEnabled, type Camera } from "../../api/camerasApi";
import { getFarmCollars, setCollarActive, type FarmCollar } from "../../api/collarsApi";
import { getFarms } from "../../api/operationsApi";
import { getSectors } from "../../api/sectorsApi";
import { useFormatters } from "../../i18n/format";
import { useAuthStore } from "../../store/authStore";
import { isAdministrator } from "../authentication/access";

const REFRESH_MS = 30_000;
type Connection = "online" | "offline" | "disabled";
type StateFilter = "all" | Connection;

const cameraConnection = (camera: Camera): Connection =>
  !camera.enabled ? "disabled" : camera.statut === "ok" ? "online" : "offline";
const collarConnection = (collar: FarmCollar): Connection =>
  !collar.is_active ? "disabled" : collar.online ? "online" : "offline";

/** Lower case, no accents: « Étable » is found by « etable ». */
const searchable = (value: string | null | undefined) =>
  (value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Every device connected to a farm (collars and cameras), whether it answers, and, for the
 * administrator, a switch to put each one on or off. The owner and the manager only look. */
export function ConnectedDevicesPanel() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const administrator = isAdministrator(useAuthStore((state) => state.user));
  const [farmId, setFarmId] = useState("");
  const [sectorId, setSectorId] = useState("");
  const [state, setState] = useState<StateFilter>("all");
  const [search, setSearch] = useState("");

  const farms = useQuery({ queryKey: ["operations", "farms"], queryFn: getFarms });
  useEffect(() => {
    if (!farmId && farms.data?.length) setFarmId(farms.data[0].id);
  }, [farmId, farms.data]);
  const enabled = Boolean(farmId);
  const collars = useQuery({ queryKey: ["farm-collars", farmId], queryFn: () => getFarmCollars(farmId), enabled, refetchInterval: REFRESH_MS });
  const cameras = useQuery({ queryKey: ["cameras", farmId], queryFn: () => getCameras(farmId), enabled, refetchInterval: REFRESH_MS, retry: false });
  const sectors = useQuery({ queryKey: ["sectors", farmId], queryFn: () => getSectors(farmId), enabled });

  const switchCollar = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => setCollarActive(farmId, id, on),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["farm-collars", farmId] }),
  });
  const switchCamera = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => setCameraEnabled(farmId, id, on),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["cameras", farmId] }),
  });

  if (farms.isPending) return <Skeleton variant="rounded" height={240} />;
  if (!farms.data?.length) return <Alert severity="info">{t("devices.noFarm")}</Alert>;

  const sectorName = new Map((sectors.data ?? []).map((sector) => [sector.id, sector.name]));
  const words = searchable(search).split(/\s+/).filter(Boolean);
  const matches = (text: string) => words.every((word) => searchable(text).includes(word));
  // A sector lies in a zone: a cow's collar belongs to the sector's zone, a camera to its sector.
  const sectorZone = (sectors.data ?? []).find((sector) => sector.id === sectorId)?.zone_id ?? null;
  const keep = (connection: Connection, inSector: boolean, text: string) =>
    (state === "all" || state === connection) && (!sectorId || inSector) && matches(text);

  const shownCollars = (collars.data ?? []).filter((collar) =>
    keep(collarConnection(collar), Boolean(sectorZone) && collar.zone_id === sectorZone, [collar.identifier, collar.animal_label, collar.zone_name].join(" ")));
  const shownCameras = (cameras.data ?? []).filter((camera) =>
    keep(cameraConnection(camera), camera.sector_id === sectorId, [camera.nom, camera.emplacement, sectorName.get(camera.sector_id)].join(" ")));
  const count = (connections: Connection[]) => ({
    online: connections.filter((value) => value === "online").length,
    total: connections.length,
  });
  const collarCount = count((collars.data ?? []).map(collarConnection));
  const cameraCount = count((cameras.data ?? []).map(cameraConnection));

  return (
    <Stack spacing={2.5}>
      <Grid container spacing={1.5}>
        <Grid item xs={12} md={3}>
          <FormControl fullWidth>
            <InputLabel id="devices-farm">{t("devices.farm")}</InputLabel>
            <Select labelId="devices-farm" label={t("devices.farm")} value={farmId} onChange={(event) => { setFarmId(event.target.value); setSectorId(""); }}>
              {farms.data.map((farm) => <MenuItem key={farm.id} value={farm.id}>{farm.name}</MenuItem>)}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <FormControl fullWidth>
            <InputLabel id="devices-sector" shrink>{t("devices.sector")}</InputLabel>
            <Select labelId="devices-sector" label={t("devices.sector")} notched displayEmpty value={sectorId} onChange={(event) => setSectorId(event.target.value)}>
              <MenuItem value="">{t("devices.allSectors")}</MenuItem>
              {(sectors.data ?? []).map((sector) => <MenuItem key={sector.id} value={sector.id}>{sector.name}</MenuItem>)}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <FormControl fullWidth>
            <InputLabel id="devices-state">{t("devices.state")}</InputLabel>
            <Select labelId="devices-state" label={t("devices.state")} value={state} onChange={(event) => setState(event.target.value as StateFilter)}>
              {(["all", "online", "offline", "disabled"] as const).map((value) => <MenuItem key={value} value={value}>{t(`devices.filter.${value}`)}</MenuItem>)}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} md={4}>
          <TextField fullWidth value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("devices.searchPlaceholder")} inputProps={{ "aria-label": t("devices.search") }} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }} />
        </Grid>
      </Grid>

      <DeviceGroup
        icon={<ContactlessOutlinedIcon color="primary" />}
        title={t("devices.collars")}
        summary={t("devices.onlineCount", collarCount)}
        loading={collars.isPending}
        error={collars.isError ? t("devices.collarsError") : null}
        empty={(collars.data ?? []).length === 0 ? t("devices.noCollars") : shownCollars.length === 0 ? t("devices.noMatch") : null}
      >
        {shownCollars.map((collar) => (
          <DeviceCard
            key={collar.id}
            name={collar.animal_label ? `${collar.animal_label} · ${collar.identifier}` : collar.identifier}
            connection={collarConnection(collar)}
            details={[
              collar.animal_label ? null : t("devices.noCow"),
              collar.zone_name ? t("devices.zone", { name: collar.zone_name }) : null,
              collar.battery_percent == null ? null : t("devices.battery", { value: Math.round(collar.battery_percent) }),
            ]}
            lastSeen={collar.last_seen_at}
            canSwitch={administrator}
            busy={switchCollar.isPending}
            onSwitch={(on) => switchCollar.mutate({ id: collar.id, on })}
          />
        ))}
      </DeviceGroup>

      <DeviceGroup
        icon={<VideocamOutlinedIcon color="primary" />}
        title={t("devices.cameras")}
        summary={t("devices.onlineCount", cameraCount)}
        loading={cameras.isPending}
        error={cameras.isError ? t("devices.camerasError") : null}
        empty={(cameras.data ?? []).length === 0 ? t("devices.noCameras") : shownCameras.length === 0 ? t("devices.noMatch") : null}
      >
        {shownCameras.map((camera) => (
          <DeviceCard
            key={camera.id}
            name={camera.nom}
            connection={cameraConnection(camera)}
            details={[
              sectorName.get(camera.sector_id) ? t("devices.inSector", { name: sectorName.get(camera.sector_id) }) : null,
              camera.flux_info?.resolution ? `${camera.flux_info.codec ?? ""} ${camera.flux_info.resolution}`.trim() : null,
              camera.analysis_enabled ? t("devices.analysisOn") : t("devices.analysisOff"),
              camera.last_error,
            ]}
            lastSeen={camera.last_test_at}
            canSwitch={administrator}
            busy={switchCamera.isPending}
            onSwitch={(on) => switchCamera.mutate({ id: camera.id, on })}
          />
        ))}
      </DeviceGroup>
      {switchCollar.isError || switchCamera.isError ? <Alert severity="error">{t("devices.switchError")}</Alert> : null}
    </Stack>
  );
}

function DeviceGroup({ icon, title, summary, loading, error, empty, children }: {
  icon: ReactNode;
  title: string;
  summary: string;
  loading: boolean;
  error: string | null;
  empty: string | null;
  children: ReactNode;
}) {
  return (
    <Paper elevation={0} sx={{ p: { xs: 2, md: 2.5 }, border: 1, borderColor: "divider" }}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          {icon}
          <Typography variant="h6" component="h2">{title}</Typography>
          <Typography color="text.secondary">{summary}</Typography>
        </Stack>
        {loading ? <Skeleton variant="rounded" height={72} /> : null}
        {error ? <Alert severity="error">{error}</Alert> : null}
        {!loading && !error && empty ? <Typography color="text.secondary">{empty}</Typography> : null}
        {!loading && !error ? <Stack spacing={1}>{children}</Stack> : null}
      </Stack>
    </Paper>
  );
}

function ConnectionBadge({ connection }: { connection: Connection }) {
  const { t } = useTranslation();
  const look = {
    online: { color: "success" as const, icon: <CheckCircleOutlineIcon /> },
    offline: { color: "warning" as const, icon: <CloudOffOutlinedIcon /> },
    disabled: { color: "default" as const, icon: <BlockIcon /> },
  }[connection];
  return <Chip icon={look.icon} color={look.color} variant={connection === "disabled" ? "outlined" : "filled"} label={t(`devices.connection.${connection}`)} sx={{ fontWeight: 700 }} />;
}

function DeviceCard({ name, connection, details, lastSeen, canSwitch, busy, onSwitch }: {
  name: string;
  connection: Connection;
  details: Array<string | null | undefined>;
  lastSeen: string | null;
  canSwitch: boolean;
  busy: boolean;
  onSwitch: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const { formatDateTime } = useFormatters();
  const active = connection !== "disabled";
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ sm: "center" }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography fontWeight={700}>{name}</Typography>
            <ConnectionBadge connection={connection} />
          </Stack>
          <Typography color="text.secondary">{details.filter(Boolean).join(" · ")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {lastSeen ? t("devices.lastSeen", { when: formatDateTime(lastSeen) }) : t("devices.neverSeen")}
          </Typography>
        </Box>
        {canSwitch ? (
          <FormControlLabel
            sx={{ m: 0, minHeight: 44 }}
            control={<Switch checked={active} disabled={busy} onChange={(event) => onSwitch(event.target.checked)} inputProps={{ "aria-label": t(active ? "devices.switchOff" : "devices.switchOn", { name }) }} />}
            label={t(active ? "devices.on" : "devices.off")}
          />
        ) : null}
      </Stack>
    </Paper>
  );
}
