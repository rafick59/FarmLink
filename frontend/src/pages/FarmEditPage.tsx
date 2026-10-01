import AddIcon from "@mui/icons-material/Add";
import RedoIcon from "@mui/icons-material/Redo";
import UndoIcon from "@mui/icons-material/Undo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import type { TFunction } from "i18next";
import { Alert, Box, Button, Chip, CircularProgress, Container, FormControl, FormControlLabel, Grid, InputLabel, MenuItem, Paper, Select, Stack, Switch, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { getFarm, getFarmZones, updateFarmLayout } from "../api/farmApi";
import { getSectors, type Sector } from "../api/sectorsApi";
import { BackIcon } from "../components/BackIcon";
import {
  FarmBoundaryEditor,
  type FarmDraftGateway,
  type FarmDraftZone,
} from "../components/map/FarmBoundaryEditor";
import { validateFarmDrawing, type DrawingError } from "../components/map/polygonValidation";
import { cameraUsesText } from "../features/farms/zoneErrors";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";
import type { FarmLayoutPayload, FarmTopology, FarmZone, PolygonGeometry } from "../types/operations";

type Point = [number, number];
// `saved` is set for the zones and gateways already in the database (their id), new ones have none.
type DraftZone = FarmDraftZone & { saved: boolean; zone_type: string; is_restricted: boolean; entry_alert_enabled: boolean; exit_alert_enabled: boolean; description: string | null; sector_id: string };
type DraftGateway = FarmDraftGateway & { saved: boolean; isActive: boolean; originalHardwareId: string; originalNetworkAddress: string };
type DrawingSnapshot = {
  farmPoints: Point[];
  zonePoints: Record<string, Point[]>;
  gatewayPositions: Record<string, Point | undefined>;
};

const zoneTypes = ["PASTURE", "BARN", "GRAZING_AREA", "MILKING_AREA", "FEEDING_AREA", "QUARANTINE", "VETERINARY_AREA", "RESTRICTED", "OTHER"];
const bands: FarmDraftGateway["frequencyBand"][] = ["EU868", "US915", "AS923", "OTHER"];

const clonePoints = (points: Point[]): Point[] => points.map(([longitude, latitude]) => [longitude, latitude]);
const samePoints = (left: Point[], right: Point[]) => left.length === right.length && left.every((point, index) => point[0] === right[index][0] && point[1] === right[index][1]);
/** The ring of a GeoJSON polygon without its closing point (the editor closes it itself). */
const ringPoints = (geometry: PolygonGeometry): Point[] => {
  const ring = (geometry.coordinates[0] ?? []).map(([longitude, latitude]) => [longitude, latitude] as Point);
  return ring.length > 1 && samePoints([ring[0]], [ring[ring.length - 1]]) ? ring.slice(0, -1) : ring;
};
const polygon = (points: Point[]): PolygonGeometry => ({ type: "Polygon", coordinates: [[...points, points[0]]] });
const newId = (kind: string) => `new-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const nameInQuotes = (detail: string) => /«\s*(.+?)\s*»/.exec(detail)?.[1] ?? "";

/** The backend answers in English: its refusals are shown in the user's language. */
function layoutErrorMessage(t: TFunction, error: unknown): string {
  if (!axios.isAxiosError(error)) return t("farmLayout.errors.saveFailed");
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") {
    const name = nameInQuotes(detail);
    if (detail.includes("camera drawing")) return t("farmLayout.errors.zoneUsedByCamera", { name, drawings: cameraUsesText(detail.split(":").slice(1).join(":").trim(), t) });
    if (detail.includes("has history")) return t("farmLayout.errors.zoneHasHistory", { name });
    if (detail.includes("already received data")) return t("farmLayout.errors.gatewayHasHistory", { name });
    if (detail.includes("another farm")) return t("farmLayout.errors.hardwareIdTaken");
    if (detail.includes("not on this farm")) return t("farmLayout.errors.notOnThisFarm");
    if (detail.includes("inside the farm outline")) return t("farmLayout.errors.drawingRefused");
    return detail;
  }
  if (!Array.isArray(detail) || detail.length === 0) return t("farmLayout.errors.saveFailed");
  const first = detail[0] as { loc?: Array<string | number>; msg?: string };
  const path = first.loc ?? [];
  if (path.includes("hardware_id")) return t("farmCreate.errors.gatewayIdTooShort");
  if (path.includes("network_address")) return t("farmCreate.errors.mqttClientRequired");
  if (path.includes("firmware_version")) return t("farmCreate.errors.firmwareRequired");
  if (first.msg?.includes("position on the map")) return t("farmCreate.errors.gatewaysNotPlaced");
  if (first.msg?.includes("same name")) return t("farmLayout.errors.sameZoneName");
  if (first.msg?.includes("same printed")) return t("farmLayout.errors.sameHardwareId");
  return first.msg ?? t("farmLayout.errors.saveFailed");
}

/** The full edit of a farm by the platform administrator: details, outline, zones and LoRa
 * gateways, saved together in one go. */
export function FarmEditPage() {
  const { t } = useTranslation();
  const { farmId = "" } = useParams();
  const user = useAuthStore((state) => state.user);
  const administrator = Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"));
  const farm = useQuery({ queryKey: ["farm", farmId], queryFn: () => getFarm(farmId), enabled: administrator && Boolean(farmId) });
  const zones = useQuery({ queryKey: ["farm-zones", farmId], queryFn: () => getFarmZones(farmId), enabled: administrator && Boolean(farmId) });
  const sectors = useQuery({ queryKey: ["sectors", farmId], queryFn: () => getSectors(farmId), enabled: administrator && Boolean(farmId) });

  if (!administrator) return <Container sx={{ py: 8 }}><Alert severity="error">{t("farmLayout.onlyAdmins")}</Alert></Container>;
  if (farm.isError || zones.isError || sectors.isError) return <Container sx={{ py: 8 }}><Alert severity="error">{t("farmLayout.loadError")}</Alert></Container>;
  if (!farm.data || !zones.data || !sectors.data) {
    return <Container sx={{ py: 8 }}><Stack direction="row" spacing={1.5} alignItems="center"><CircularProgress size={22} /><Typography>{t("farmLayout.loading")}</Typography></Stack></Container>;
  }
  // Keyed by farm: another farm opened on the same page starts from its own values.
  return <FarmLayoutEditor key={farm.data.id} farm={farm.data} zones={zones.data} sectors={sectors.data} />;
}

function FarmLayoutEditor({ farm, zones: savedZones, sectors }: { farm: FarmTopology; zones: FarmZone[]; sectors: Sector[] }) {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState(farm.name);
  const [ownerName, setOwnerName] = useState(farm.owner_name ?? "");
  const [address, setAddress] = useState(farm.address ?? "");
  const [city, setCity] = useState(farm.city ?? "");
  const [region, setRegion] = useState(farm.region ?? "");
  const [postalCode, setPostalCode] = useState(farm.postal_code ?? "");
  const [country, setCountry] = useState(farm.country ?? "");
  const [farmPoints, setFarmPoints] = useState<Point[]>(() => ringPoints(farm.boundary));
  const [zones, setZones] = useState<DraftZone[]>(() => savedZones.map((zone) => ({
    id: zone.id,
    saved: true,
    name: zone.name,
    zone_type: zone.zone_type,
    is_restricted: zone.is_restricted,
    entry_alert_enabled: zone.entry_alert_enabled,
    exit_alert_enabled: zone.exit_alert_enabled,
    description: zone.description,
    sector_id: zone.sector_id ?? "",
    points: ringPoints(zone.boundary),
  })));
  const [gateways, setGateways] = useState<DraftGateway[]>(() => farm.lora_gateways.map((gateway) => ({
    id: gateway.id,
    saved: true,
    isActive: gateway.is_active ?? true,
    name: gateway.name,
    hardwareId: gateway.hardware_id,
    networkAddress: gateway.network_address ?? "",
    frequencyBand: (bands.includes(gateway.frequency_band as FarmDraftGateway["frequencyBand"]) ? gateway.frequency_band : "OTHER") as FarmDraftGateway["frequencyBand"],
    firmwareVersion: gateway.firmware_version ?? "",
    ipAddress: gateway.ip_address ?? "",
    position: gateway.latitude != null && gateway.longitude != null ? [gateway.longitude, gateway.latitude] : undefined,
    originalHardwareId: gateway.hardware_id,
    originalNetworkAddress: gateway.network_address ?? "",
  })));
  const [undoStack, setUndoStack] = useState<DrawingSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<DrawingSnapshot[]>([]);
  const [activeTarget, setActiveTarget] = useState<"farm" | string>("farm");
  const [drawingTarget, setDrawingTarget] = useState<"farm" | string | null>(null);
  const [validationError, setValidationError] = useState("");
  // The map opens on the farm (the middle of its outline).
  const [mapCenter] = useState<[number, number] | undefined>(() => {
    const points = ringPoints(farm.boundary);
    if (points.length === 0) return undefined;
    return [points.reduce((sum, point) => sum + point[1], 0) / points.length, points.reduce((sum, point) => sum + point[0], 0) / points.length];
  });
  const saveMutation = useMutation({
    mutationFn: (payload: FarmLayoutPayload) => updateFarmLayout(farm.id, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      navigate(`/farms/${farm.id}`);
    },
  });

  const updateZone = (zoneId: string, values: Partial<DraftZone>) => setZones((current) => current.map((zone) => zone.id === zoneId ? { ...zone, ...values } : zone));
  const updateGateway = (gatewayId: string, values: Partial<DraftGateway>) => setGateways((current) => current.map((gateway) => gateway.id === gatewayId ? { ...gateway, ...values } : gateway));
  const captureDrawing = (): DrawingSnapshot => ({
    farmPoints: clonePoints(farmPoints),
    zonePoints: Object.fromEntries(zones.map((zone) => [zone.id, clonePoints(zone.points)])),
    gatewayPositions: Object.fromEntries(gateways.map((gateway) => [gateway.id, gateway.position ? [...gateway.position] as Point : undefined])),
  });
  const applyDrawing = (snapshot: DrawingSnapshot) => {
    setFarmPoints(clonePoints(snapshot.farmPoints));
    setZones((current) => current.map((zone) => snapshot.zonePoints[zone.id] ? { ...zone, points: clonePoints(snapshot.zonePoints[zone.id]) } : zone));
    setGateways((current) => current.map((gateway) => Object.prototype.hasOwnProperty.call(snapshot.gatewayPositions, gateway.id)
      ? { ...gateway, position: snapshot.gatewayPositions[gateway.id] ? [...snapshot.gatewayPositions[gateway.id]!] as Point : undefined }
      : gateway));
    setValidationError("");
  };
  const recordDrawingChange = (change: () => void) => {
    setUndoStack((current) => [...current, captureDrawing()]);
    setRedoStack([]);
    change();
    setValidationError("");
  };
  const changeFarmPoints = (points: Point[]) => {
    if (!samePoints(farmPoints, points)) recordDrawingChange(() => setFarmPoints(points));
  };
  const changeZonePoints = (zoneId: string, points: Point[]) => {
    const currentPoints = zones.find((zone) => zone.id === zoneId)?.points;
    if (currentPoints && !samePoints(currentPoints, points)) recordDrawingChange(() => updateZone(zoneId, { points }));
  };
  const changeGatewayPosition = (gatewayId: string, position: Point) => {
    const currentPosition = gateways.find((gateway) => gateway.id === gatewayId)?.position;
    if (!currentPosition || currentPosition[0] !== position[0] || currentPosition[1] !== position[1]) {
      recordDrawingChange(() => updateGateway(gatewayId, { position }));
    }
  };
  const undoDrawing = () => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) return;
    setUndoStack((current) => current.slice(0, -1));
    setRedoStack((current) => [...current, captureDrawing()]);
    applyDrawing(previous);
  };
  const redoDrawing = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    setRedoStack((current) => current.slice(0, -1));
    setUndoStack((current) => [...current, captureDrawing()]);
    applyDrawing(next);
  };

  const addZone = () => {
    const zone: DraftZone = { id: newId("zone"), saved: false, name: t("farmCreate.zoneLabel", { number: zones.length + 1 }), zone_type: "PASTURE", is_restricted: false, entry_alert_enabled: true, exit_alert_enabled: true, description: null, sector_id: "", points: [] };
    setZones([...zones, zone]);
    setActiveTarget(zone.id);
    setDrawingTarget(zone.id);
  };
  const addGateway = () => {
    const gateway: DraftGateway = { id: newId("gateway"), saved: false, isActive: true, name: t("farmCreate.gatewayLabel", { number: gateways.length + 1 }), hardwareId: "", networkAddress: "", frequencyBand: "EU868", firmwareVersion: "", ipAddress: "", originalHardwareId: "", originalNetworkAddress: "" };
    setGateways([...gateways, gateway]);
    setActiveTarget(`gateway:${gateway.id}`);
    setDrawingTarget(null);
  };
  const identityChanged = (gateway: DraftGateway) => gateway.saved && (gateway.hardwareId.trim() !== gateway.originalHardwareId || gateway.networkAddress.trim() !== gateway.originalNetworkAddress);

  const zoneDisplayName = (index: number) => zones[index]?.name.trim() || t("farmCreate.zoneLabel", { number: index + 1 });
  const drawingErrorMessage = (drawingError: DrawingError) => {
    if (drawingError.code === "farmSelfIntersection") return t("farmCreate.drawingErrors.farmSelfIntersection");
    if (drawingError.code === "zonesOverlap") {
      return t("farmCreate.drawingErrors.zonesOverlap", { zone: zoneDisplayName(drawingError.zoneIndex), other: zoneDisplayName(drawingError.otherIndex) });
    }
    return t(`farmCreate.drawingErrors.${drawingError.code}`, { zone: zoneDisplayName(drawingError.zoneIndex) });
  };

  const save = () => {
    if (!name.trim()) { setValidationError(t("farmCreate.errors.nameRequired")); return; }
    if (farmPoints.length < 3) { setValidationError(t("farmCreate.errors.farmNeedsPoints")); return; }
    if (zones.some((zone) => !zone.name.trim() || zone.points.length < 3)) { setValidationError(t("farmCreate.errors.zonesIncomplete")); return; }
    const zoneNames = zones.map((zone) => zone.name.trim().toLowerCase());
    if (new Set(zoneNames).size !== zoneNames.length) { setValidationError(t("farmLayout.errors.sameZoneName")); return; }
    if (gateways.some((gateway) => !gateway.saved && !gateway.position)) { setValidationError(t("farmCreate.errors.gatewaysNotPlaced")); return; }
    if (gateways.some((gateway) => !gateway.name.trim() || !gateway.hardwareId.trim() || !gateway.networkAddress.trim() || !gateway.firmwareVersion.trim())) {
      setValidationError(t("farmCreate.errors.gatewaysIncomplete"));
      return;
    }
    if (gateways.some((gateway) => gateway.hardwareId.trim().length < 8)) { setValidationError(t("farmCreate.errors.gatewayIdTooShort")); return; }
    const hardwareIds = gateways.map((gateway) => gateway.hardwareId.trim().toLowerCase());
    if (new Set(hardwareIds).size !== hardwareIds.length) { setValidationError(t("farmLayout.errors.sameHardwareId")); return; }
    const drawingError = validateFarmDrawing(farmPoints, zones);
    if (drawingError) { setValidationError(drawingErrorMessage(drawingError)); return; }
    setDrawingTarget(null);
    setValidationError("");
    const optional = (value: string) => value.trim() || null;
    saveMutation.mutate({
      name: name.trim(),
      owner_name: optional(ownerName),
      address: optional(address),
      city: optional(city),
      region: optional(region),
      country: optional(country),
      postal_code: optional(postalCode),
      boundary: polygon(farmPoints),
      zones: zones.map((zone) => ({
        id: zone.saved ? zone.id : null,
        name: zone.name.trim(),
        zone_type: zone.zone_type,
        is_restricted: zone.is_restricted,
        entry_alert_enabled: zone.entry_alert_enabled,
        exit_alert_enabled: zone.exit_alert_enabled,
        description: zone.description,
        sector_id: zone.sector_id || null,
        boundary: polygon(zone.points),
      })),
      lora_gateways: gateways.map((gateway) => ({
        id: gateway.saved ? gateway.id : null,
        name: gateway.name.trim(),
        hardware_id: gateway.hardwareId.trim(),
        network_address: gateway.networkAddress.trim(),
        frequency_band: gateway.frequencyBand,
        communication_protocol: "MQTT",
        firmware_version: gateway.firmwareVersion.trim(),
        ip_address: optional(gateway.ipAddress),
        latitude: gateway.position ? gateway.position[1] : null,
        longitude: gateway.position ? gateway.position[0] : null,
        is_active: gateway.isActive,
      })),
    });
  };

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box>
          <Button variant="text" startIcon={<BackIcon />} onClick={() => navigate("/farms")} sx={{ minHeight: 44 }}>{t("common.backToFarms")}</Button>
          <Typography variant="h4" sx={{ mt: 1 }}>{t("farmLayout.title", { name: farm.name })}</Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>{t("farmLayout.description")}</Typography>
        </Box>
        <Grid container spacing={2}>
          <Grid item xs={12} lg={5}>
            <Stack spacing={2}>
              <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                <Stack spacing={1.5}>
                  <Typography variant="h6">{t("farmCreate.farmDetails")}</Typography>
                  <TextField label={t("farmEdit.name")} value={name} onChange={(event) => setName(event.target.value)} required />
                  <TextField label={t("farmEdit.ownerName")} value={ownerName} onChange={(event) => setOwnerName(event.target.value)} />
                  <TextField label={t("farmEdit.address")} value={address} onChange={(event) => setAddress(event.target.value)} />
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}><TextField label={t("farmEdit.city")} value={city} onChange={(event) => setCity(event.target.value)} fullWidth /><TextField label={t("farmEdit.region")} value={region} onChange={(event) => setRegion(event.target.value)} fullWidth /></Stack>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}><TextField label={t("farmEdit.postalCode")} value={postalCode} onChange={(event) => setPostalCode(event.target.value)} fullWidth /><TextField label={t("farmEdit.country")} value={country} onChange={(event) => setCountry(event.target.value)} fullWidth /></Stack>
                  <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                    <Button variant={activeTarget === "farm" ? "contained" : "outlined"} sx={{ minHeight: 44 }} onClick={() => { setActiveTarget("farm"); setDrawingTarget(drawingTarget === "farm" ? null : farmPoints.length >= 3 ? null : "farm"); }}>{drawingTarget === "farm" ? t("common.finishDrawing") : farmPoints.length >= 3 ? t("common.adjustBoundary") : t("farmCreate.drawFarmBoundary")}</Button>
                    <Button variant="text" sx={{ minHeight: 44 }} disabled={farmPoints.length === 0} onClick={() => { changeFarmPoints([]); setActiveTarget("farm"); setDrawingTarget("farm"); }}>{t("common.clear")}</Button>
                    <Typography variant="body2" color="text.secondary">{t("farmCreate.points", { value: farmPoints.length })}</Typography>
                  </Stack>
                </Stack>
              </Paper>
              <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                <Stack spacing={2}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}><Typography variant="h6">{t("farmCreate.zonesAndCoverage")}</Typography><Button variant="outlined" startIcon={<AddIcon />} sx={{ minHeight: 44 }} onClick={addZone}>{t("farmCreate.addZone")}</Button></Stack>
                  {zones.map((zone, index) => <Paper key={zone.id} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack spacing={1.25}>
                      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1}>
                        <Stack direction="row" spacing={1} alignItems="center"><Typography fontWeight={700}>{t("farmCreate.zoneLabel", { number: index + 1 })}</Typography>{zone.saved ? null : <Chip size="small" color="info" label={t("farmLayout.new")} />}</Stack>
                        <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
                          <Button size="small" sx={{ minHeight: 44 }} variant={activeTarget === zone.id ? "contained" : "outlined"} onClick={() => { setActiveTarget(zone.id); setDrawingTarget(drawingTarget === zone.id ? null : zone.points.length >= 3 ? null : zone.id); }}>{drawingTarget === zone.id ? t("common.finishDrawing") : zone.points.length >= 3 ? t("farmCreate.adjustZone") : t("common.drawZone")}</Button>
                          <Button size="small" sx={{ minHeight: 44 }} variant="text" disabled={zone.points.length === 0} onClick={() => { changeZonePoints(zone.id, []); setActiveTarget(zone.id); setDrawingTarget(zone.id); }}>{t("common.clear")}</Button>
                          {zones.length > 1 ? <Button size="small" sx={{ minHeight: 44 }} variant="text" color="error" onClick={() => { setZones(zones.filter((candidate) => candidate.id !== zone.id)); setActiveTarget("farm"); setDrawingTarget(null); }}>{t("common.remove")}</Button> : null}
                        </Stack>
                      </Stack>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}><TextField label={t("common.zoneName")} value={zone.name} onChange={(event) => updateZone(zone.id, { name: event.target.value })} fullWidth /><FormControl fullWidth><InputLabel id={`zone-type-${zone.id}`}>{t("common.type")}</InputLabel><Select labelId={`zone-type-${zone.id}`} label={t("common.type")} value={zone.zone_type} onChange={(event) => updateZone(zone.id, { zone_type: event.target.value })}>{zoneTypes.map((type) => <MenuItem key={type} value={type}>{enumLabel("zoneType", type)}</MenuItem>)}</Select></FormControl></Stack>
                      <TextField select fullWidth label={t("farmDetail.zoneSector")} value={zone.sector_id} onChange={(event) => updateZone(zone.id, { sector_id: event.target.value })}><MenuItem value=""><em>{t("farmDetail.noSector")}</em></MenuItem>{sectors.map((sector) => <MenuItem key={sector.id} value={sector.id}>{sector.name}</MenuItem>)}</TextField>
                    </Stack>
                  </Paper>)}
                  <Typography variant="body2" color="text.secondary">{t("farmLayout.zoneRemoveHint")}</Typography>
                </Stack>
              </Paper>
              <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                <Stack spacing={1.5}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                    <Box>
                      <Typography variant="h6">{t("farmCreate.loraGateways")}</Typography>
                      <Typography variant="body2" color="text.secondary">{t("farmLayout.gatewaysDescription")}</Typography>
                    </Box>
                    <Button variant="outlined" startIcon={<AddIcon />} sx={{ minHeight: 44 }} onClick={addGateway}>{t("farmCreate.addGateway")}</Button>
                  </Stack>
                  {gateways.map((gateway, index) => <Paper key={gateway.id} variant="outlined" sx={{ p: 1.5, opacity: gateway.isActive ? 1 : 0.8 }}>
                    <Stack spacing={1.25}>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} justifyContent="space-between" alignItems={{ sm: "center" }}>
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography fontWeight={700}>{t("farmCreate.gatewayLabel", { number: index + 1 })}</Typography>
                            {gateway.saved ? null : <Chip size="small" color="info" label={t("farmLayout.new")} />}
                            {gateway.isActive ? null : <Chip size="small" label={t("farmLayout.deactivated")} />}
                          </Stack>
                          <Typography variant="body2" color="text.secondary">{gateway.position ? t("farmCreate.positionSelected") : t("farmCreate.selectThenClick")}</Typography>
                        </Box>
                        <Stack direction="row" spacing={0.5}>
                          <Button size="small" sx={{ minHeight: 44 }} variant={activeTarget === `gateway:${gateway.id}` ? "contained" : "outlined"} onClick={() => { setActiveTarget(`gateway:${gateway.id}`); setDrawingTarget(null); }}>{t("farmCreate.placeOnMap")}</Button>
                          {gateways.length > 1 ? <Button size="small" sx={{ minHeight: 44 }} variant="text" color="error" onClick={() => { setGateways(gateways.filter((candidate) => candidate.id !== gateway.id)); setActiveTarget("farm"); }}>{t("common.remove")}</Button> : null}
                        </Stack>
                      </Stack>
                      <Grid container spacing={1}>
                        <Grid item xs={12} sm={6}><TextField label={t("common.gatewayName")} value={gateway.name} onChange={(event) => updateGateway(gateway.id, { name: event.target.value })} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><TextField label={t("common.printedGatewayId")} value={gateway.hardwareId} onChange={(event) => updateGateway(gateway.id, { hardwareId: event.target.value })} helperText={t("farmCreate.printedIdHelper")} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><TextField label={t("common.mqttClientName")} value={gateway.networkAddress} onChange={(event) => updateGateway(gateway.id, { networkAddress: event.target.value })} helperText={t("farmCreate.mqttHelper")} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><FormControl fullWidth required><InputLabel id={`gateway-band-${gateway.id}`}>{t("common.radioBand")}</InputLabel><Select labelId={`gateway-band-${gateway.id}`} label={t("common.radioBand")} value={gateway.frequencyBand} onChange={(event) => updateGateway(gateway.id, { frequencyBand: event.target.value as FarmDraftGateway["frequencyBand"] })}>{bands.map((band) => <MenuItem key={band} value={band}>{band}</MenuItem>)}</Select></FormControl></Grid>
                        <Grid item xs={12} sm={6}><TextField label={t("common.firmwareVersion")} value={gateway.firmwareVersion} onChange={(event) => updateGateway(gateway.id, { firmwareVersion: event.target.value })} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><TextField label={t("common.localIpOptional")} value={gateway.ipAddress} onChange={(event) => updateGateway(gateway.id, { ipAddress: event.target.value })} placeholder="192.168.1.40" fullWidth /></Grid>
                      </Grid>
                      <FormControlLabel sx={{ minHeight: 44 }} control={<Switch checked={gateway.isActive} onChange={(event) => updateGateway(gateway.id, { isActive: event.target.checked })} />} label={t("farmLayout.gatewayActive")} />
                      {identityChanged(gateway) ? <Alert severity="warning">{t("farmLayout.identityWarning")}</Alert> : null}
                    </Stack>
                  </Paper>)}
                  <Typography variant="body2" color="text.secondary">{t("farmLayout.gatewayRemoveHint")}</Typography>
                </Stack>
              </Paper>
            </Stack>
          </Grid>
          <Grid item xs={12} lg={7}>
            <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mb: 1 }}>
              <Button variant="outlined" startIcon={<UndoIcon />} sx={{ minHeight: 44 }} disabled={undoStack.length === 0} onClick={undoDrawing}>{t("farmCreate.undo")}</Button>
              <Button variant="outlined" startIcon={<RedoIcon />} sx={{ minHeight: 44 }} disabled={redoStack.length === 0} onClick={redoDrawing}>{t("farmCreate.redo")}</Button>
            </Stack>
            <Paper elevation={0} sx={{ overflow: "hidden", border: 1, borderColor: "divider" }}><FarmBoundaryEditor farmPoints={farmPoints} zones={zones} gateways={gateways} activeTarget={activeTarget} drawingTarget={drawingTarget} center={mapCenter} onFarmPointsChange={changeFarmPoints} onZonePointsChange={changeZonePoints} onGatewayPositionChange={changeGatewayPosition} /></Paper>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{t("farmCreate.editHint")}</Typography>
          </Grid>
        </Grid>
        {validationError ? <Alert severity="error">{validationError}</Alert> : null}
        {saveMutation.isError ? <Alert severity="error">{layoutErrorMessage(t, saveMutation.error)}</Alert> : null}
        <Stack direction={{ xs: "column-reverse", sm: "row" }} spacing={1.5} justifyContent="flex-end">
          <Button size="large" variant="outlined" sx={{ minHeight: 48 }} onClick={() => navigate("/farms")} disabled={saveMutation.isPending}>{t("farmLayout.cancel")}</Button>
          <Button size="large" variant="contained" sx={{ minHeight: 48 }} disabled={saveMutation.isPending || !name.trim()} onClick={save}>{saveMutation.isPending ? t("farmLayout.saving") : t("farmLayout.submit")}</Button>
        </Stack>
      </Stack>
    </Container>
  );
}
