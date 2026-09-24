import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import AddIcon from "@mui/icons-material/Add";
import RedoIcon from "@mui/icons-material/Redo";
import SearchIcon from "@mui/icons-material/Search";
import UndoIcon from "@mui/icons-material/Undo";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";
import { Alert, Box, Button, Chip, Container, FormControl, Grid, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { createFarm } from "../api/farmApi";
import { searchMaps } from "../api/mapsApi";
import {
  FarmBoundaryEditor,
  type FarmDraftGateway,
  type FarmDraftZone,
} from "../components/map/FarmBoundaryEditor";
import { validateFarmDrawing } from "../components/map/polygonValidation";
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

function creationErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) return "The farm could not be saved. Please check the form.";
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (!Array.isArray(detail) || detail.length === 0) {
    return "The farm could not be saved. Please check the form.";
  }
  const first = detail[0] as { loc?: Array<string | number>; msg?: string };
  const path = first.loc ?? [];
  if (path.includes("hardware_id")) {
    return "The printed LoRa gateway ID must contain at least 8 characters.";
  }
  if (path.includes("network_address")) {
    return "Enter the MQTT client name configured on the LoRa gateway.";
  }
  if (path.includes("firmware_version")) {
    return "Enter the LoRa gateway firmware version.";
  }
  if (path.includes("boundary") || path.includes("coordinates")) {
    return first.msg ?? "One of the drawn boundaries is invalid.";
  }
  return first.msg ?? "The farm could not be saved. Please check the highlighted fields.";
}

const newZone = (number: number): DraftZone => ({
  id: `zone-${Date.now()}-${number}`,
  name: `Zone ${number}`,
  zone_type: "PASTURE",
  points: [],
});

const newGateway = (number: number): FarmDraftGateway => ({
  id: `gateway-${Date.now()}-${number}`,
  name: `LoRa gateway ${number}`,
  hardwareId: "",
  networkAddress: "",
  frequencyBand: "EU868",
  firmwareVersion: "",
  ipAddress: "",
});

export function FarmCreatePage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const administrator = Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"));
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [farmPoints, setFarmPoints] = useState<Point[]>([]);
  const [zones, setZones] = useState<DraftZone[]>([newZone(1)]);
  const [gateways, setGateways] = useState<FarmDraftGateway[]>([newGateway(1)]);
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

  if (!administrator) return <Container sx={{ py: 8 }}><Alert severity="error">Only system administrators can create farms.</Alert></Container>;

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

  const create = () => {
    if (!name.trim()) { setValidationError("Enter a name for the farm."); return; }
    if (farmPoints.length < 3) { setValidationError("Draw the farm boundary with at least three points."); return; }
    if (zones.some((zone) => !zone.name.trim() || zone.points.length < 3)) { setValidationError("Every zone needs a name and at least three drawn points."); return; }
    if (gateways.some((gateway) => !gateway.position)) { setValidationError("Place each LoRa gateway on the map."); return; }
    if (gateways.some((gateway) => !gateway.name.trim() || !gateway.hardwareId.trim() || !gateway.networkAddress.trim() || !gateway.firmwareVersion.trim())) {
      setValidationError("Complete the name, printed gateway ID, MQTT client name, and firmware for every LoRa gateway.");
      return;
    }
    if (gateways.some((gateway) => gateway.hardwareId.trim().length < 8)) {
      setValidationError("The printed LoRa gateway ID must contain at least 8 characters.");
      return;
    }
    const drawingError = validateFarmDrawing(farmPoints, zones);
    if (drawingError) {
      setValidationError(drawingError);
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
          <Button variant="text" startIcon={<ArrowBackIcon />} onClick={() => navigate("/farms")}>Back to farms</Button>
          <Typography variant="h4" sx={{ mt: 1 }}>Create a farm</Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>Draw the farm and its zones, then place one or more LoRa gateways where they are needed. Codes are generated automatically. Add and assign people separately in User management.</Typography>
        </Box>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack spacing={1.5}>
            <Typography variant="h6">Find the farm address</Typography>
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
              <TextField label="Search address or place" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} fullWidth />
              <Button variant="outlined" startIcon={<SearchIcon />} disabled={searchQuery.trim().length < 2 || searchMutation.isPending} onClick={() => searchMutation.mutate(searchQuery)}>Search map</Button>
            </Stack>
            {searchMutation.isError ? <Alert severity="error">Address search is unavailable. You can still position the map manually and draw the polygons.</Alert> : null}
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
                  <Typography variant="h6">Farm details</Typography>
                  <TextField label="Farm name" value={name} onChange={(event) => setName(event.target.value)} required />
                  <TextField label="Address" value={address} onChange={(event) => setAddress(event.target.value)} />
                  <Stack direction="row" spacing={1.5}><TextField label="City" value={city} onChange={(event) => setCity(event.target.value)} fullWidth /><TextField label="Country" value={country} onChange={(event) => setCountry(event.target.value)} fullWidth /></Stack>
                  <Stack direction="row" spacing={1} alignItems="center"><Button variant={activeTarget === "farm" ? "contained" : "outlined"} onClick={() => { setActiveTarget("farm"); setDrawingTarget(drawingTarget === "farm" ? null : farmPoints.length >= 3 ? null : "farm"); }}>{drawingTarget === "farm" ? "Finish drawing" : farmPoints.length >= 3 ? "Adjust boundary" : "Draw farm boundary"}</Button><Button variant="text" disabled={farmPoints.length === 0} onClick={() => { changeFarmPoints([]); setDrawingTarget("farm"); }}>Clear</Button><Typography variant="body2" color="text.secondary">{farmPoints.length} points</Typography></Stack>
                </Stack>
              </Paper>
              <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                <Stack spacing={2}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="h6">Zones and coverage</Typography><Button variant="outlined" startIcon={<AddIcon />} onClick={() => { const zone = newZone(zones.length + 1); setZones([...zones, zone]); setActiveTarget(zone.id); setDrawingTarget(zone.id); }}>Add zone</Button></Stack>
                  {zones.map((zone, index) => <Paper key={zone.id} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack spacing={1.25}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography fontWeight={700}>Zone {index + 1}</Typography><Stack direction="row" spacing={0.5}><Button size="small" variant={activeTarget === zone.id ? "contained" : "outlined"} onClick={() => { setActiveTarget(zone.id); setDrawingTarget(drawingTarget === zone.id ? null : zone.points.length >= 3 ? null : zone.id); }}>{drawingTarget === zone.id ? "Finish drawing" : zone.points.length >= 3 ? "Adjust zone" : "Draw zone"}</Button><Button size="small" variant="text" disabled={zone.points.length === 0} onClick={() => { changeZonePoints(zone.id, []); setDrawingTarget(zone.id); }}>Clear</Button>{zones.length > 1 ? <Button size="small" variant="text" color="error" onClick={() => { setZones(zones.filter((candidate) => candidate.id !== zone.id)); setActiveTarget("farm"); setDrawingTarget(null); }}>Remove</Button> : null}</Stack></Stack>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}><TextField label="Zone name" value={zone.name} onChange={(event) => updateZone(zone.id, { name: event.target.value })} fullWidth /><FormControl fullWidth><InputLabel id={`zone-type-${zone.id}`}>Type</InputLabel><Select labelId={`zone-type-${zone.id}`} label="Type" value={zone.zone_type} onChange={(event) => updateZone(zone.id, { zone_type: event.target.value })}>{["PASTURE", "BARN", "GRAZING_AREA", "MILKING_AREA", "FEEDING_AREA", "QUARANTINE", "VETERINARY_AREA", "RESTRICTED", "OTHER"].map((type) => <MenuItem key={type} value={type}>{type.replace(/_/g, " ")}</MenuItem>)}</Select></FormControl></Stack>
                    </Stack>
                  </Paper>)}
                </Stack>
              </Paper>
              <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                <Stack spacing={1.5}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Box>
                      <Typography variant="h6">LoRa gateways</Typography>
                      <Typography variant="body2" color="text.secondary">Enter the identity printed on each physical gateway so the farm server can recognize its messages. FarmPulse still creates its own database code automatically.</Typography>
                    </Box>
                    <Button variant="outlined" startIcon={<AddIcon />} onClick={() => { const gateway = newGateway(gateways.length + 1); setGateways([...gateways, gateway]); setActiveTarget(`gateway:${gateway.id}`); }}>Add gateway</Button>
                  </Stack>
                  {gateways.map((gateway, index) => <Paper key={gateway.id} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack spacing={1.25}>
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} justifyContent="space-between" alignItems={{ sm: "center" }}>
                        <Box>
                          <Typography fontWeight={700}>LoRa gateway {index + 1}</Typography>
                          <Typography variant="body2" color="text.secondary">{gateway.position ? "Position selected — drag its marker to adjust." : "Select it, then click the map to place it."}</Typography>
                        </Box>
                        <Stack direction="row" spacing={0.5}>
                          <Button size="small" variant={activeTarget === `gateway:${gateway.id}` ? "contained" : "outlined"} onClick={() => { setActiveTarget(`gateway:${gateway.id}`); setDrawingTarget(null); }}>Place on map</Button>
                          {gateways.length > 1 ? <Button size="small" variant="text" color="error" onClick={() => { setGateways(gateways.filter((candidate) => candidate.id !== gateway.id)); setActiveTarget("farm"); }}>Remove</Button> : null}
                        </Stack>
                      </Stack>
                      <Grid container spacing={1}>
                        <Grid item xs={12} sm={6}><TextField label="Gateway name" value={gateway.name} onChange={(event) => updateGateway(gateway.id, { name: event.target.value })} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><TextField label="Printed gateway ID / EUI" value={gateway.hardwareId} onChange={(event) => updateGateway(gateway.id, { hardwareId: event.target.value })} helperText="Unique value printed on the gateway" required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><TextField label="MQTT client name" value={gateway.networkAddress} onChange={(event) => updateGateway(gateway.id, { networkAddress: event.target.value })} helperText="The name configured in the gateway" required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><FormControl fullWidth required><InputLabel id={`gateway-band-${gateway.id}`}>Radio band</InputLabel><Select labelId={`gateway-band-${gateway.id}`} label="Radio band" value={gateway.frequencyBand} onChange={(event) => updateGateway(gateway.id, { frequencyBand: event.target.value as FarmDraftGateway["frequencyBand"] })}>{["EU868", "US915", "AS923", "OTHER"].map((band) => <MenuItem key={band} value={band}>{band}</MenuItem>)}</Select></FormControl></Grid>
                        <Grid item xs={12} sm={6}><TextField label="Firmware version" value={gateway.firmwareVersion} onChange={(event) => updateGateway(gateway.id, { firmwareVersion: event.target.value })} required fullWidth /></Grid>
                        <Grid item xs={12} sm={6}><TextField label="Local IP address (optional)" value={gateway.ipAddress} onChange={(event) => updateGateway(gateway.id, { ipAddress: event.target.value })} placeholder="192.168.1.40" fullWidth /></Grid>
                      </Grid>
                    </Stack>
                  </Paper>)}
                </Stack>
              </Paper>
            </Stack>
          </Grid>
          <Grid item xs={12} lg={7}>
            <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mb: 1 }}>
              <Button variant="outlined" startIcon={<UndoIcon />} disabled={undoStack.length === 0} onClick={undoDrawing}>Undo</Button>
              <Button variant="outlined" startIcon={<RedoIcon />} disabled={redoStack.length === 0} onClick={redoDrawing}>Redo</Button>
            </Stack>
            <Paper elevation={0} sx={{ overflow: "hidden", border: 1, borderColor: "divider" }}><FarmBoundaryEditor farmPoints={farmPoints} zones={zones} gateways={gateways} activeTarget={activeTarget} drawingTarget={drawingTarget} center={mapCenter} onFarmPointsChange={changeFarmPoints} onZonePointsChange={changeZonePoints} onGatewayPositionChange={changeGatewayPosition} /></Paper>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Select Finish drawing before adjusting points. Then drag a point or select a small + handle between two points. Ordinary map clicks will no longer add accidental points.</Typography>
          </Grid>
        </Grid>
        {validationError ? <Alert severity="error">{validationError}</Alert> : null}
        {createMutation.isError ? <Alert severity="error">{creationErrorMessage(createMutation.error)}</Alert> : null}
        <Button size="large" variant="contained" disabled={createMutation.isPending || !name.trim()} onClick={create}>Create farm</Button>
      </Stack>
    </Container>
  );
}
