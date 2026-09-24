import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";
import PeopleIcon from "@mui/icons-material/People";
import RouterIcon from "@mui/icons-material/Router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, CircularProgress, Container, FormControl, Grid, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from "@mui/material";
import { useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { createFarmZone, deleteFarmZone, getFarm, getFarmMembers, getFarmZones, updateFarmZone } from "../api/farmApi";
import { FarmZoneMap } from "../components/map/FarmZoneMap";
import { geometryToPoints } from "../components/map/mapGeometry";
import { useAuthStore } from "../store/authStore";
import type { FarmZone } from "../types/operations";

function isAdministrator(user: ReturnType<typeof useAuthStore.getState>["user"]) { return Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN")); }
function formatRole(role: string) { return role === "FARM_WORKER" ? "Employee" : role.replace("FARM_", "").replace(/_/g, " "); }

export function FarmDetailPage() {
  const { farmId } = useParams<{ farmId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const administrator = isAdministrator(useAuthStore((state) => state.user));
  const [draftPoints, setDraftPoints] = useState<[number, number][]>([]);
  const [drawingZone, setDrawingZone] = useState(false);
  const [zoneName, setZoneName] = useState("");
  const [zoneType, setZoneType] = useState("PASTURE");
  const [zoneRestricted, setZoneRestricted] = useState(false);
  const [editingZone, setEditingZone] = useState<FarmZone | null>(null);
  const [zoneError, setZoneError] = useState("");
  const farmQuery = useQuery({ queryKey: ["farm", farmId], queryFn: () => getFarm(farmId ?? ""), enabled: Boolean(farmId) });
  const membersQuery = useQuery({ queryKey: ["farm-members", farmId], queryFn: () => getFarmMembers(farmId ?? ""), enabled: Boolean(farmId && farmQuery.data?.capabilities.can_manage_users) });
  const zonesQuery = useQuery({ queryKey: ["farm-zones", farmId], queryFn: () => getFarmZones(farmId ?? ""), enabled: Boolean(farmId) });
  const refreshMap = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["farm", farmId] }), queryClient.invalidateQueries({ queryKey: ["farm-zones", farmId] })]);
  const clearZoneDraft = () => { setDraftPoints([]); setDrawingZone(false); setZoneName(""); setZoneType("PASTURE"); setZoneRestricted(false); setEditingZone(null); setZoneError(""); };
  const zoneBoundary = () => ({ type: "Polygon" as const, coordinates: [[...draftPoints, draftPoints[0]]] });
  const createZoneMutation = useMutation({ mutationFn: (payload: Parameters<typeof createFarmZone>[1]) => createFarmZone(farmId ?? "", payload), onSuccess: () => { clearZoneDraft(); void refreshMap(); }, onError: () => setZoneError("The zone could not be saved. It must stay inside the farm and cannot overlap another zone.") });
  const updateZoneMutation = useMutation({ mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateFarmZone>[1] }) => updateFarmZone(id, payload), onSuccess: () => { clearZoneDraft(); void refreshMap(); }, onError: () => setZoneError("The zone could not be updated. Check that its boundary stays inside the farm without overlapping another zone.") });
  const deleteZoneMutation = useMutation({ mutationFn: deleteFarmZone, onSuccess: () => void refreshMap(), onError: () => setZoneError("The final zone cannot be removed, because every farm must retain at least one zone.") });
  const saveZone = () => {
    if (!zoneName.trim()) { setZoneError("Give the zone a name before saving it."); return; }
    if (!editingZone && draftPoints.length < 3) { setZoneError("Use Draw zone and place at least three points inside the farm boundary."); return; }
    const values = { name: zoneName.trim(), zone_type: zoneType, is_restricted: zoneRestricted, entry_alert_enabled: true, exit_alert_enabled: true };
    if (editingZone) { updateZoneMutation.mutate({ id: editingZone.id, payload: { ...values, ...(draftPoints.length >= 3 ? { boundary: zoneBoundary() } : {}) } }); return; }
    createZoneMutation.mutate({ ...values, boundary: zoneBoundary() });
  };

  if (farmQuery.isPending) return <CenteredState><CircularProgress aria-label="Loading farm" /></CenteredState>;
  if (farmQuery.isError || !farmQuery.data) return <CenteredState><Alert severity="error">You cannot access this farm, or it no longer exists.</Alert><Button variant="text" onClick={() => navigate("/farms")}>Back to farms</Button></CenteredState>;
  const farm = farmQuery.data;
  return <Container maxWidth="xl" sx={{ py: 4 }}><Stack spacing={3}>
    <Box><Button variant="text" startIcon={<ArrowBackIcon />} onClick={() => navigate("/farms")}>Back to farms</Button><Typography variant="h4" component="h1" sx={{ mt: 1 }}>{farm.name}</Typography><Typography color="text.secondary">{farm.code} · {farm.owner_name ?? "No owner assigned"}</Typography></Box>
    <Paper elevation={0} sx={{ overflow: "hidden", border: 1, borderColor: "divider" }}><FarmZoneMap farm={farm} zones={zonesQuery.data ?? []} draftPoints={draftPoints} editable={administrator} drawing={drawingZone} onDraftPointsChange={(points) => { setDraftPoints(points); setZoneError(""); }} /></Paper>
    <Grid container spacing={2}><Grid item xs={12} md={4}><SummaryCard label="LoRa gateways" value={farm.lora_gateway_count} /></Grid><Grid item xs={12} md={4}><SummaryCard label="Zones" value={farm.zone_count} /></Grid><Grid item xs={12} md={4}><SummaryCard label="Farm status" value={farm.status} /></Grid></Grid>
    <SectionTitle icon={<MapOutlinedIcon color="primary" />} title="Farm zones" />
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack spacing={2}>
      {administrator ? <><Typography color="text.secondary">Administrators can add a zone or select an existing one to adjust its boundary. Zones are shown in different colours on the labelled satellite map.</Typography><Stack direction={{ xs: "column", md: "row" }} spacing={1.5}><TextField label="Zone name" value={zoneName} onChange={(event) => setZoneName(event.target.value)} required fullWidth /><FormControl fullWidth><InputLabel id="zone-type">Zone type</InputLabel><Select labelId="zone-type" label="Zone type" value={zoneType} onChange={(event) => setZoneType(event.target.value)}>{["PASTURE", "BARN", "GRAZING_AREA", "MILKING_AREA", "FEEDING_AREA", "QUARANTINE", "VETERINARY_AREA", "RESTRICTED", "OTHER"].map((type) => <MenuItem key={type} value={type}>{type.replace(/_/g, " ")}</MenuItem>)}</Select></FormControl><FormControl fullWidth><InputLabel id="zone-access">Access</InputLabel><Select labelId="zone-access" label="Access" value={zoneRestricted ? "restricted" : "standard"} onChange={(event) => setZoneRestricted(event.target.value === "restricted")}><MenuItem value="standard">Standard</MenuItem><MenuItem value="restricted">Restricted</MenuItem></Select></FormControl></Stack><Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap"><Button variant={drawingZone ? "contained" : "outlined"} onClick={() => setDrawingZone(!drawingZone)}>{drawingZone ? "Finish drawing" : editingZone ? "Adjust boundary" : "Draw zone"}</Button><Button variant="contained" disabled={createZoneMutation.isPending || updateZoneMutation.isPending} onClick={saveZone}>{editingZone ? "Update zone" : "Save zone"}</Button><Button variant="outlined" onClick={clearZoneDraft}>{editingZone ? "Cancel edit" : "Clear draft"}</Button><Typography variant="body2" color="text.secondary">{draftPoints.length} boundary points {drawingZone ? "· click to add points or drag a point to adjust" : ""}</Typography></Stack>{zoneError ? <Alert severity="error">{zoneError}</Alert> : null}</> : <Typography color="text.secondary">Zones are read-only for your assigned farm role.</Typography>}
      {zonesQuery.isError ? <Alert severity="error">Unable to load this farm’s zones.</Alert> : null}{(zonesQuery.data ?? []).length === 0 ? <Typography color="text.secondary">No zones have been created yet.</Typography> : null}
      {(zonesQuery.data ?? []).map((zone) => <Stack key={zone.id} direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1} sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}><Box><Typography fontWeight={700}>{zone.name}</Typography><Typography variant="body2" color="text.secondary">{zone.code ? `${zone.code} · ` : ""}{zone.zone_type.replace(/_/g, " ")}{zone.is_restricted ? " · restricted" : ""}</Typography></Box>{administrator ? <Stack direction="row" spacing={1}><Button size="small" variant="outlined" onClick={() => { setEditingZone(zone); setZoneName(zone.name); setZoneType(zone.zone_type); setZoneRestricted(zone.is_restricted); setDraftPoints(geometryToPoints(zone.boundary)); setDrawingZone(true); setZoneError(""); }}>Edit boundary</Button><Button size="small" variant="outlined" color="error" startIcon={<DeleteOutlineIcon />} disabled={deleteZoneMutation.isPending} onClick={() => deleteZoneMutation.mutate(zone.id)}>Delete</Button></Stack> : null}</Stack>)}
    </Stack></Paper>
    <SectionTitle icon={<RouterIcon color="primary" />} title="Infrastructure" />
    <Grid container spacing={2}>{farm.lora_gateways.map((gateway) => <Grid item xs={12} md={6} key={gateway.id}><Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack direction="row" justifyContent="space-between" alignItems="center"><Box><Typography fontWeight={700}>{gateway.name}</Typography><Typography variant="body2" color="text.secondary">Gateway ID: {gateway.hardware_id} · MQTT client: {gateway.network_address ?? "Not set"} · {gateway.frequency_band}{gateway.latitude != null && gateway.longitude != null ? ` · ${gateway.latitude.toFixed(5)}, ${gateway.longitude.toFixed(5)}` : ""}{gateway.last_seen_at ? ` · seen ${new Date(gateway.last_seen_at).toLocaleString()}` : ""}</Typography></Box><Chip label={gateway.status} color={gateway.status === "online" ? "success" : "warning"} size="small" /></Stack></Paper></Grid>)}</Grid>
    <SectionTitle icon={<PeopleIcon color="primary" />} title="Farm users" />
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack spacing={1.5}>{farm.capabilities.can_manage_users ? <><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography color="text.secondary">View and manage the people assigned to this farm.</Typography><Button variant="outlined" onClick={() => navigate("/users")}>User management</Button></Stack>{membersQuery.isPending ? <CircularProgress size={24} /> : null}{membersQuery.isError ? <Alert severity="error">Unable to load this farm’s members.</Alert> : null}{membersQuery.data?.map((member) => <Stack key={member.user_id} direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1} sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}><Box><Typography fontWeight={700}>{member.full_name}</Typography><Typography variant="body2" color="text.secondary">{member.email}</Typography></Box><Chip label={formatRole(member.role_name)} color="primary" variant="outlined" size="small" /></Stack>)}</> : <Typography color="text.secondary">Your farm team is managed by the owner or manager.</Typography>}</Stack></Paper>
  </Stack></Container>;
}

function CenteredState({ children }: { children: ReactNode }) { return <Container maxWidth="sm" sx={{ py: 8 }}><Stack spacing={2} alignItems="center">{children}</Stack></Container>; }
function SummaryCard({ label, value }: { label: string; value: string | number }) { return <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Typography color="text.secondary" variant="body2">{label}</Typography><Typography variant="h4" sx={{ mt: 1 }}>{value}</Typography></Paper>; }
function SectionTitle({ icon, title }: { icon: ReactNode; title: string }) { return <Stack direction="row" spacing={1} alignItems="center">{icon}<Typography variant="h5">{title}</Typography></Stack>; }
