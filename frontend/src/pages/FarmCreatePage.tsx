import AddIcon from "@mui/icons-material/Add";
import RedoIcon from "@mui/icons-material/Redo";
import SearchIcon from "@mui/icons-material/Search";
import UndoIcon from "@mui/icons-material/Undo";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";
import type { TFunction } from "i18next";
import { Alert, Box, Button, Chip, Container, FormControl, Grid, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { createFarm } from "../api/farmApi";
import { searchMaps } from "../api/mapsApi";
import { BackIcon } from "../components/BackIcon";
import {
  FarmBoundaryEditor,
  type FarmDraftGateway,
  type FarmDraftZone,
} from "../components/map/FarmBoundaryEditor";
import { validateFarmDrawing, type DrawingError } from "../components/map/polygonValidation";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";
import type { FarmCreatePayload } from "../types/operations";

type DraftZone = FarmDraftZone & { zone_type: string };
type Point = [number, number];
type DrawingSnapshot = {
  farmPoints: Point[];
  zonePoints: Record<string, Point[]>;
  gatewayPositions: Record<string, Point | undefined>;
};

const clonePoints = (points: Point[]): Point[] => points.map(([longitude, latitude]) => [longitude, latitude]);
const samePoints = (left: Point[], right: Point[]) => left.length === right.length && left.every((point, index) => point[0] === right[index][0] && point[1] === right[index][1]);

function creationErrorMessage(t: TFunction, error: unknown): string {
  if (!axios.isAxiosError(error)) return t("farmCreate.errors.saveFailed");
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (!Array.isArray(detail) || detail.length === 0) {
    return t("farmCreate.errors.saveFailed");
  }
  const first = detail[0] as { loc?: Array<string | number>; msg?: string };
  const path = first.loc ?? [];
  if (path.includes("hardware_id")) {
    return t("farmCreate.errors.gatewayIdTooShort");
  }
  if (path.includes("network_address")) {
    return t("farmCreate.errors.mqttClientRequired");
  }
  if (path.includes("firmware_version")) {
    return t("farmCreate.errors.firmwareRequired");
  }
  if (path.includes("boundary") || path.includes("coordinates")) {
    return first.msg ?? t("farmCreate.errors.invalidBoundary");
  }
  return first.msg ?? t("farmCreate.errors.saveFailed");
}

const newZone = (number: number, name: string): DraftZone => ({
  id: `zone-${Date.now()}-${number}`,
  name,
  zone_type: "PASTURE",
  points: [],
});

const newGateway = (number: number, name: string): FarmDraftGateway => ({
  id: `gateway-${Date.now()}-${number}`,
  name,
  hardwareId: "",
  networkAddress: "",
  frequencyBand: "EU868",
  firmwareVersion: "",
  ipAddress: "",
});

export function FarmCreatePage() {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const administrator = Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"));
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [farmPoints, setFarmPoints] = useState<Point[]>([]);
  const [zones, setZones] = useState<DraftZone[]>(() => [newZone(1, t("farmCreate.zoneLabel", { number: 1 }))]);
  // No gateway by default: the prototype's collars reach the PC over WiFi (gateways come with the Pi).
  const [gateways, setGateways] = useState<FarmDraftGateway[]>([]);
  const [undoStack, setUndoStack] = useState<DrawingSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<DrawingSnapshot[]>([]);
  const [activeTarget, setActiveTarget] = useState<"farm" | string>("farm");
  const [drawingTarget, setDrawingTarget] = useState<"farm" | string | null>("farm");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Awaited<ReturnType<typeof searchMaps>>>([]);
  const [mapCenter, setMapCenter] = useState<[number, number] | undefined>();
  const [validationError, setValidationError] = useState("");
  const searchMutation = useMutation({ mutationFn: searchMaps, onSuccess: setSearchResults });
  const createMutation = useMutation({ mutationFn: (payload: FarmCreatePayload) => createFarm(payload), onSuccess: (farm) => navigate(`/farms/${farm.id}`) });

  if (!administrator) return <Container sx={{ py: 8 }}><Alert severity="error">{t("farmCreate.onlyAdmins")}</Alert></Container>;

  const updateZone = (zoneId: string, values: Partial<DraftZone>) => setZones((current) => current.map((zone) => zone.id === zoneId ? { ...zone, ...values } : zone));
  const updateGateway = (gatewayId: string, values: Partial<FarmDraftGateway>) => setGateways((current) => current.map((gateway) => gateway.id === gatewayId ? { ...gateway, ...values } : gateway));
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

  const zoneDisplayName = (index: number) => zones[index]?.name.trim() || t("farmCreate.zoneLabel", { number: index + 1 });
  const drawingErrorMessage = (drawingError: DrawingError) => {
    if (drawingError.code === "farmSelfIntersection") return t("farmCreate.drawingErrors.farmSelfIntersection");
    if (drawingError.code === "zonesOverlap") {
      return t("farmCreate.drawingErrors.zonesOverlap", { zone: zoneDisplayName(drawingError.zoneIndex), other: zoneDisplayName(drawingError.otherIndex) });
    }
    return t(`farmCreate.drawingErrors.${drawingError.code}`, { zone: zoneDisplayName(drawingError.zoneIndex) });
  };

  const create = () => {
    if (!name.trim()) { setValidationError(t("farmCreate.errors.nameRequired")); return; }
    if (farmPoints.length < 3) { setValidationError(t("farmCreate.errors.farmNeedsPoints")); return; }
    if (zones.some((zone) => !zone.name.trim() || zone.points.length < 3)) { setValidationError(t("farmCreate.errors.zonesIncomplete")); return; }
    if (gateways.some((gateway) => !gateway.position)) { setValidationError(t("farmCreate.errors.gatewaysNotPlaced")); return; }
    if (gateways.some((gateway) => !gateway.name.trim() || !gateway.hardwareId.trim() || !gateway.networkAddress.trim() || !gateway.firmwareVersion.trim())) {
      setValidationError(t("farmCreate.errors.gatewaysIncomplete"));
      return;
    }
    if (gateways.some((gateway) => gateway.hardwareId.trim().length < 8)) {
      setValidationError(t("farmCreate.errors.gatewayIdTooShort"));
      return;
    }
    const drawingError = validateFarmDrawing(farmPoints, zones);
    if (drawingError) {
      setValidationError(drawingErrorMessage(drawingError));
      return;
    }
    setDrawingTarget(null);
    setValidationError("");
    createMutation.mutate({
      name: name.trim(),
      address: address || undefined,
      city: city || undefined,
      country: country || undefined,
      boundary: { type: "Polygon", coordinates: [[...farmPoints, farmPoints[0]]] },
      zones: zones.map((zone) => ({
        name: zone.name.trim(),
        zone_type: zone.zone_type,
        is_restricted: false,
        entry_alert_enabled: true,
        exit_alert_enabled: true,
        boundary: { type: "Polygon", coordinates: [[...zone.points, zone.points[0]]] },
      })),
      lora_gateways: gateways.map((gateway) => ({
        name: gateway.name.trim(),
        hardware_id: gateway.hardwareId.trim(),
        network_address: gateway.networkAddress.trim(),
        frequency_band: gateway.frequencyBand,
        communication_protocol: "MQTT",
        firmware_version: gateway.firmwareVersion.trim(),
        ip_address: gateway.ipAddress.trim() || undefined,
        latitude: gateway.position![1],
        longitude: gateway.position![0],
      })),
    });
  };

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box>
          <Button variant="text" startIcon={<BackIcon />} onClick={() => navigate("/farms")}>{t("common.backToFarms")}</Button>
          <Typography variant="h4" sx={{ mt: 1 }}>{t("farmCreate.title")}</Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>{t("farmCreate.description")}</Typography>
        </Box>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack spacing={1.5}>
            <Typography variant="h6">{t("farmCreate.findAddress")}</Typography>
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
              <TextField label={t("farmCreate.searchLabel")} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} fullWidth />
              <Button variant="outlined" startIcon={<SearchIcon />} disabled={searchQuery.trim().length < 2 || searchMutation.isPending} onClick={() => searchMutation.mutate(searchQuery)}>{t("farmCreate.searchButton")}</Button>
            </Stack>
            {searchMutation.isError ? <Alert severity="error">{t("farmCreate.searchUnavailable")}</Alert> : null}
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {searchResults.map((result) => <Chip key={`${result.latitude}-${result.longitude}`} label={`${result.name}${result.address ? ` · ${result.address}` : ""}`} clickable onClick={() => { setMapCenter([result.latitude, result.longitude]); setAddress(result.address ?? address); }} />)}
            </Stack>
          </Stack>
        </Paper>
        <Grid container spacing={2}>
          <Grid item xs={12} lg={5}>
            <Stack spacing={2}>
              <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                <Stack spacing={1.5}>
                  <Typography variant="h6">{t("farmCreate.farmDetails")}</Typography>
                  <TextField label={t("farmCreate.farmName")} value={name} onChange={(event) => setName(event.target.value)} required />
                  <TextField label={t("farmCreate.address")} value={address} onChange={(event) => setAddress(event.target.value)} />
                  <Stack direction="row" spacing={1.5}><TextField label={t("farmCreate.city")} value={city} onChange={(event) => setCity(event.target.value)} fullWidth /><TextField label={t("farmCreate.country")} value={country} onChange={(event) => setCountry(event.target.value)} fullWidth /></Stack>
                  <Stack direction="row" spacing={1} alignItems="center"><Button variant={activeTarget === "farm" ? "contained" : "outlined"} onClick={() => { setActiveTarget("farm"); setDrawingTarget(drawingTarget === "farm" ? null : farmPoints.length >= 3 ? null : "farm"); }}>{drawingTarget === "farm" ? t("common.finishDrawing") : farmPoints.length >= 3 ? t("common.adjustBoundary") : t("farmCreate.drawFarmBoundary")}</Button><Button variant="text" disabled={farmPoints.length === 0} onClick={() => { changeFarmPoints([]); setDrawingTarget("farm"); }}>{t("common.clear")}</Button><Typography variant="body2" color="text.secondary">{t("farmCreate.points", { value: farmPoints.length })}</Typography></Stack>
                </Stack>
              </Paper>
              <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                <Stack spacing={2}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="h6">{t("farmCreate.zonesAndCoverage")}</Typography><Button variant="outlined" startIcon={<AddIcon />} onClick={() => { const zone = newZone(zones.length + 1, t("farmCreate.zoneLabel", { number: zones.length + 1 })); setZones([...zones, zone]); setActiveTarget(zone.id); setDrawingTarget(zone.id); }}>{t("farmCreate.addZone")}</Button></Stack>
                  {zones.map((zone, index) => <Paper key={zone.id} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack spacing={1.25}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography fontWeight={700}>{t("farmCreate.zoneLabel", { number: index + 1 })}</Typography><Stack direction="row" spacing={0.5}><Button size="small" variant={activeTarget === zone.id ? "contained" : "outlined"} onClick={() => { setActiveTarget(zone.id); setDrawingTarget(drawingTarget === zone.id ? null : zone.points.length >= 3 ? null : zone.id); }}>{drawingTarget === zone.id ? t("common.finishDrawing") : zone.points.length >= 3 ? t("farmCreate.adjustZone") : t("common.drawZone")}</Button><Button size="small" variant="text" disabled={zone.points.length === 0} onClick={() => { changeZonePoints(zone.id, []); setDrawingTarget(zone.id); }}>{t("common.clear")}</Button>{zones.length > 1 ? <Button size="small" variant="text" color="error" onClick={() => { setZones(zones.filter((candidate) => candidate.id !== zone.id)); setActiveTarget("farm"); setDrawingTarget(null); }}>{t("common.remove")}</Button> : null}</Stack></Stack>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}><TextField label={t("common.zoneName")} value={zone.name} onChange={(event) => updateZone(zone.id, { name: event.target.value })} fullWidth /><FormControl fullWidth><InputLabel id={`zone-type-${zone.id}`}>{t("common.type")}</InputLabel><Select labelId={`zone-type-${zone.id}`} label={t("common.type")} value={zone.zone_type} onChange={(event) => updateZone(zone.id, { zone_type: event.target.value })}>{["PASTURE", "BARN", "GRAZING_AREA", "MILKING_AREA", "FEEDING_AREA", "QUARANTINE", "VETERINARY_AREA", "RESTRICTED", "OTHER"].map((type) => <MenuItem key={type} value={type}>{enumLabel("zoneType", type)}</MenuItem>)}</Select></FormControl></Stack>
                    </Stack>
                  </Paper>)}
                </Stack>
              </Paper>
              <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                <Stack spacing={1.5}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Box>
                      <Typography variant="h6">{t("farmCreate.loraGateways")}</Typography>
                      <Typography variant="body2" color="text.secondary">{t("farmCreate.loraGatewaysDescription")}</Typography>
                    </Box>
                    <Button variant="outlined" startIcon={<AddIcon />} onClick={() => { const gateway = newGateway(gateways.length + 1, t("farmCreate.gatewayLabel", { number: gateways.length + 1 })); setGateways([...gateways, gateway]); setActiveTarget(`gateway:${gateway.id}`); }}>{t("farmCreate.addGateway")}</Button>
                  </Stack>
                  {gateways.map((gateway, index) => <Paper key={gateway.id} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack spacing={1.25}>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} justifyContent="space-between" alignItems={{ sm: "center" }}>
                        <Box>
                          <Typography fontWeight={700}>{t("farmCreate.gatewayLabel", { number: index + 1 })}</Typography>
                          <Typography variant="body2" color="text.secondary">{gateway.position ? t("farmCreate.positionSelected") : t("farmCreate.selectThenClick")}</Typography>
                        </Box>
                        <Stack direction="row" spacing={0.5}>
                          <Button size="small" variant={activeTarget === `gateway:${gateway.id}` ? "contained" : "outlined"} onClick={() => { setActiveTarget(`gateway:${gateway.id}`); setDrawingTarget(null); }}>{t("farmCreate.placeOnMap")}</Button>
                          {gateways.length > 0 ? <Button size="small" variant="text" color="error" onClick={() => { setGateways(gateways.filter((candidate) => candidate.id !== gateway.id)); setActiveTarget("farm"); }}>{t("common.remove")}</Button> : null}
                        </Stack>
                      </Stack>
                      <Grid container spacing={1}>
                        <Grid item xs={12} sm={6}><TextField label={t("common.gatewayName")} value={gateway.name} onChange={(event) => updateGateway(gateway.id, { name: event.target.value })} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><TextField label={t("common.printedGatewayId")} value={gateway.hardwareId} onChange={(event) => updateGateway(gateway.id, { hardwareId: event.target.value })} helperText={t("farmCreate.printedIdHelper")} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><TextField label={t("common.mqttClientName")} value={gateway.networkAddress} onChange={(event) => updateGateway(gateway.id, { networkAddress: event.target.value })} helperText={t("farmCreate.mqttHelper")} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><FormControl fullWidth required><InputLabel id={`gateway-band-${gateway.id}`}>{t("common.radioBand")}</InputLabel><Select labelId={`gateway-band-${gateway.id}`} label={t("common.radioBand")} value={gateway.frequencyBand} onChange={(event) => updateGateway(gateway.id, { frequencyBand: event.target.value as FarmDraftGateway["frequencyBand"] })}>{["EU868", "US915", "AS923", "OTHER"].map((band) => <MenuItem key={band} value={band}>{band}</MenuItem>)}</Select></FormControl></Grid>
                        <Grid item xs={12} sm={6}><TextField label={t("common.firmwareVersion")} value={gateway.firmwareVersion} onChange={(event) => updateGateway(gateway.id, { firmwareVersion: event.target.value })} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><TextField label={t("common.localIpOptional")} value={gateway.ipAddress} onChange={(event) => updateGateway(gateway.id, { ipAddress: event.target.value })} placeholder="192.168.1.40" fullWidth /></Grid>
                      </Grid>
                    </Stack>
                  </Paper>)}
                </Stack>
              </Paper>
            </Stack>
          </Grid>
          <Grid item xs={12} lg={7}>
            <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mb: 1 }}>
              <Button variant="outlined" startIcon={<UndoIcon />} disabled={undoStack.length === 0} onClick={undoDrawing}>{t("farmCreate.undo")}</Button>
              <Button variant="outlined" startIcon={<RedoIcon />} disabled={redoStack.length === 0} onClick={redoDrawing}>{t("farmCreate.redo")}</Button>
            </Stack>
            <Paper elevation={0} sx={{ overflow: "hidden", border: 1, borderColor: "divider" }}><FarmBoundaryEditor farmPoints={farmPoints} zones={zones} gateways={gateways} activeTarget={activeTarget} drawingTarget={drawingTarget} center={mapCenter} onFarmPointsChange={changeFarmPoints} onZonePointsChange={changeZonePoints} onGatewayPositionChange={changeGatewayPosition} /></Paper>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{t("farmCreate.editHint")}</Typography>
          </Grid>
        </Grid>
        {validationError ? <Alert severity="error">{validationError}</Alert> : null}
        {createMutation.isError ? <Alert severity="error">{creationErrorMessage(t, createMutation.error)}</Alert> : null}
        <Button size="large" variant="contained" disabled={createMutation.isPending || !name.trim()} onClick={create}>{t("farmCreate.submit")}</Button>
      </Stack>
    </Container>
  );
}
