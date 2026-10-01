import ViewQuiltOutlinedIcon from "@mui/icons-material/ViewQuiltOutlined";
import NotificationsActiveOutlinedIcon from "@mui/icons-material/NotificationsActiveOutlined";
import ArchiveOutlinedIcon from "@mui/icons-material/ArchiveOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import UnarchiveOutlinedIcon from "@mui/icons-material/UnarchiveOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";
import PeopleIcon from "@mui/icons-material/People";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import RouterIcon from "@mui/icons-material/Router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, CircularProgress, Container, FormControl, Grid, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from "@mui/material";
import axios from "axios";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { getMyFarms } from "../api/calendarApi";
import { getCameraAccess, getCameras, setCameraPlacement, type Camera } from "../api/camerasApi";
import { getSectors } from "../api/sectorsApi";
import { createFarmZone, deleteFarmZone, getFarm, getFarmMembers, getFarmZones, setFarmArchived, updateFarmZone } from "../api/farmApi";
import { BackIcon } from "../components/BackIcon";
import { FarmZoneMap } from "../components/map/FarmZoneMap";
import { geometryToPoints } from "../components/map/mapGeometry";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FarmCamerasPanel } from "../features/cameras/FarmCamerasPanel";
import { EditFarmDialog } from "../features/farms/EditFarmDialog";
import { SectorsPanel } from "../features/farms/SectorsPanel";
import { useOnline } from "../features/documents/documentHelpers";
import { FarmBackgroundLayers } from "../features/mapBackground/FarmBackgroundLayers";
import { FarmBackgroundPanel } from "../features/mapBackground/FarmBackgroundPanel";
import { useFarmBackground } from "../features/mapBackground/useFarmBackground";
import type { Point } from "../features/mapBackground/homography";
import { zoneDeleteMessage } from "../features/farms/zoneErrors";
import { NotificationSettingsPanel } from "../features/notifications/NotificationSettingsPanel";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";
import type { FarmZone } from "../types/operations";

function isAdministrator(user: ReturnType<typeof useAuthStore.getState>["user"]) { return Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN")); }

export function FarmDetailPage() {
  const { t } = useTranslation();
  const { formatDateTime, enumLabel } = useFormatters();
  const { farmId } = useParams<{ farmId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const administrator = isAdministrator(useAuthStore((state) => state.user));
  const [draftPoints, setDraftPoints] = useState<[number, number][]>([]);
  const [drawingZone, setDrawingZone] = useState(false);
  const [zoneName, setZoneName] = useState("");
  const [zoneType, setZoneType] = useState("PASTURE");
  const [zoneRestricted, setZoneRestricted] = useState(false);
  const [zoneSector, setZoneSector] = useState("");
  const [editingZone, setEditingZone] = useState<FarmZone | null>(null);
  const [zoneError, setZoneError] = useState("");
  const farmQuery = useQuery({ queryKey: ["farm", farmId], queryFn: () => getFarm(farmId ?? ""), enabled: Boolean(farmId) });
  const [editingFarm, setEditingFarm] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const archiveMutation = useMutation({
    mutationFn: (archived: boolean) => setFarmArchived(farmId ?? "", archived),
    onSuccess: async () => {
      setConfirmArchive(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["farm", farmId] }),
        queryClient.invalidateQueries({ queryKey: ["operations", "farms"] }),
      ]);
    },
    onError: () => setConfirmArchive(false),
  });
  const membersQuery = useQuery({ queryKey: ["farm-members", farmId], queryFn: () => getFarmMembers(farmId ?? ""), enabled: Boolean(farmId && farmQuery.data?.capabilities.can_manage_users) });
  // The farm's sectors: a zone may belong to one of them.
  const sectorsQuery = useQuery({ queryKey: ["sectors", farmId], queryFn: () => getSectors(farmId ?? ""), enabled: Boolean(farmId) });
  const sectorName = useMemo(() => new Map((sectorsQuery.data ?? []).map((sector) => [sector.id, sector.name])), [sectorsQuery.data]);
  const zonesQuery = useQuery({ queryKey: ["farm-zones", farmId], queryFn: () => getFarmZones(farmId ?? ""), enabled: Boolean(farmId) });
  const online = useOnline();
  const myFarms = useQuery({ queryKey: ["me", "farms"], queryFn: getMyFarms });
  // The map's background image: sent and set by the owner and the administrators.
  const canEditBackground = administrator || myFarms.data?.find((item) => item.farm_id === farmId)?.role_name === "FARM_OWNER";
  const farmRing = useMemo(() => (farmQuery.data?.boundary.coordinates[0] ?? []) as Point[], [farmQuery.data]);
  const background = useFarmBackground(farmId ?? "", farmRing);
  const refreshMap = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["farm", farmId] }), queryClient.invalidateQueries({ queryKey: ["farm-zones", farmId] })]);
  const clearZoneDraft = () => { setDraftPoints([]); setDrawingZone(false); setZoneName(""); setZoneType("PASTURE"); setZoneRestricted(false); setZoneSector(""); setEditingZone(null); setZoneError(""); };
  const zoneBoundary = () => ({ type: "Polygon" as const, coordinates: [[...draftPoints, draftPoints[0]]] });
  const createZoneMutation = useMutation({ mutationFn: (payload: Parameters<typeof createFarmZone>[1]) => createFarmZone(farmId ?? "", payload), onSuccess: () => { clearZoneDraft(); void refreshMap(); }, onError: () => setZoneError(t("farmDetail.zoneSaveError")) });
  const updateZoneMutation = useMutation({ mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateFarmZone>[1] }) => updateFarmZone(id, payload), onSuccess: () => { clearZoneDraft(); void refreshMap(); }, onError: () => setZoneError(t("farmDetail.zoneUpdateError")) });
  const deleteZoneMutation = useMutation({ mutationFn: deleteFarmZone, onSuccess: () => void refreshMap(), onError: (error) => setZoneError(zoneDeleteMessage(error, t)) });
  // The farm's cameras (camera service, may be away): the zone each one watches, its place on the map.
  const cameraAccess = useQuery({ queryKey: ["camera-access", farmId], queryFn: () => getCameraAccess(farmId ?? ""), enabled: Boolean(farmId), retry: false });
  const camerasQuery = useQuery({ queryKey: ["cameras", farmId], queryFn: () => getCameras(farmId ?? ""), enabled: Boolean(farmId && cameraAccess.data?.can_view), retry: false });
  const camerasAway = (cameraAccess.isError && !(axios.isAxiosError(cameraAccess.error) && cameraAccess.error.response?.status === 403)) || camerasQuery.isError;
  const [placingCameraId, setPlacingCameraId] = useState<string | null>(null);
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const placeCamera = useMutation({
    mutationFn: ({ id, position }: { id: string; position: [number, number] | null }) => setCameraPlacement(farmId ?? "", id, position),
    onSuccess: (fresh) => {
      queryClient.setQueryData<Camera[]>(["cameras", farmId], (list) => list?.map((item) => (item.id === fresh.id ? fresh : item)));
      setPlacingCameraId(null);
    },
  });
  const startPlacing = (cameraId: string | null) => {
    setPlacingCameraId(cameraId);
    placeCamera.reset();
    if (cameraId) { setDrawingZone(false); mapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  };
  const saveZone = () => {
    if (!zoneName.trim()) { setZoneError(t("farmDetail.zoneNameRequired")); return; }
    if (!editingZone && draftPoints.length < 3) { setZoneError(t("farmDetail.zoneNeedsPoints")); return; }
    const values = { name: zoneName.trim(), zone_type: zoneType, is_restricted: zoneRestricted, entry_alert_enabled: true, exit_alert_enabled: true, sector_id: zoneSector || null };
    if (editingZone) { updateZoneMutation.mutate({ id: editingZone.id, payload: { ...values, ...(draftPoints.length >= 3 ? { boundary: zoneBoundary() } : {}) } }); return; }
    createZoneMutation.mutate({ ...values, boundary: zoneBoundary() });
  };

  if (farmQuery.isPending) return <CenteredState><CircularProgress aria-label={t("farmDetail.loading")} /></CenteredState>;
  if (farmQuery.isError || !farmQuery.data) return <CenteredState><Alert severity="error">{t("farmDetail.notFound")}</Alert><Button variant="text" onClick={() => navigate("/farms")}>{t("common.backToFarms")}</Button></CenteredState>;
  const farm = farmQuery.data;
  const canManageZones = Boolean(farm.capabilities.can_manage_zones);
  return <Container maxWidth="xl" sx={{ py: 4 }}><Stack spacing={3}>
    <Box><Button variant="text" startIcon={<BackIcon />} onClick={() => navigate("/farms")}>{t("common.backToFarms")}</Button><Typography variant="h4" component="h1" sx={{ mt: 1 }}>{farm.name}</Typography><Typography color="text.secondary">{farm.code} · {farm.owner_name ?? t("farms.noOwner")}</Typography>{farm.address || farm.city ? <Typography color="text.secondary">{[farm.address, farm.postal_code, farm.city, farm.country].filter(Boolean).join(", ")}</Typography> : null}{farm.capabilities.can_edit_details || farm.capabilities.can_archive ? <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 2 }}>{farm.capabilities.can_edit_details ? <Button variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => setEditingFarm(true)} sx={{ minHeight: 44 }}>{t("farmEdit.button")}</Button> : null}{farm.capabilities.can_archive ? <Button variant="outlined" color={farm.status === "archived" ? "primary" : "warning"} startIcon={farm.status === "archived" ? <UnarchiveOutlinedIcon /> : <ArchiveOutlinedIcon />} onClick={() => setConfirmArchive(true)} sx={{ minHeight: 44 }}>{farm.status === "archived" ? t("farmEdit.restore") : t("farmEdit.archive")}</Button> : null}</Stack> : null}</Box>
    {farm.status === "archived" ? <Alert severity="warning">{t("farmEdit.archivedBanner")}</Alert> : null}
    {archiveMutation.isError ? <Alert severity="error">{t("farmEdit.archiveError")}</Alert> : null}
    {editingFarm ? <EditFarmDialog farm={farm} onClose={() => setEditingFarm(false)} /> : null}
    <ConfirmDialog open={confirmArchive} title={farm.status === "archived" ? t("farmEdit.restoreTitle") : t("farmEdit.archiveTitle")} message={farm.status === "archived" ? t("farmEdit.restoreText", { name: farm.name }) : t("farmEdit.archiveText", { name: farm.name })} confirmLabel={farm.status === "archived" ? t("farmEdit.restore") : t("farmEdit.archive")} cancelLabel={t("documents.cancel")} destructive={farm.status !== "archived"} pending={archiveMutation.isPending} onConfirm={() => archiveMutation.mutate(farm.status !== "archived")} onClose={() => setConfirmArchive(false)} />
    <Paper ref={mapRef} elevation={0} sx={{ overflow: "hidden", border: 1, borderColor: "divider", scrollMarginTop: 96 }}><FarmZoneMap farm={farm} zones={zonesQuery.data ?? []} draftPoints={draftPoints} editable={canManageZones} drawing={drawingZone} onDraftPointsChange={(points) => { setDraftPoints(points); setZoneError(""); }} cameras={camerasQuery.data} placingCamera={Boolean(placingCameraId) && !placeCamera.isPending} onCameraPlaced={(position) => { if (placingCameraId) placeCamera.mutate({ id: placingCameraId, position }); }} selectedCameraId={selectedCameraId} camerasLink={`/cameras?ferme=${farm.id}`}><FarmBackgroundLayers state={background} zones={zonesQuery.data ?? []} /></FarmZoneMap><Box sx={{ p: 2, borderTop: 1, borderColor: "divider" }}><FarmBackgroundPanel farmId={farm.id} state={background} canEdit={canEditBackground} online={online} /></Box></Paper>
    <Grid container spacing={2}><Grid item xs={12} md={4}><SummaryCard label={t("farmDetail.loraGateways")} value={farm.lora_gateway_count} /></Grid><Grid item xs={12} md={4}><SummaryCard label={t("farmDetail.zones")} value={farm.zone_count} /></Grid><Grid item xs={12} md={4}><SummaryCard label={t("farmDetail.farmStatus")} value={enumLabel("farmStatus", farm.status)} /></Grid></Grid>
    <SectionTitle icon={<MapOutlinedIcon color="primary" />} title={t("farmDetail.farmZones")} />
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack spacing={2}>
      {canManageZones ? <><Typography color="text.secondary">{t("farmDetail.zonesHelp")}</Typography><Stack direction={{ xs: "column", md: "row" }} spacing={1.5}><TextField label={t("common.zoneName")} value={zoneName} onChange={(event) => setZoneName(event.target.value)} required fullWidth /><FormControl fullWidth><InputLabel id="zone-type">{t("farmDetail.zoneType")}</InputLabel><Select labelId="zone-type" label={t("farmDetail.zoneType")} value={zoneType} onChange={(event) => setZoneType(event.target.value)}>{["PASTURE", "BARN", "GRAZING_AREA", "MILKING_AREA", "FEEDING_AREA", "QUARANTINE", "VETERINARY_AREA", "RESTRICTED", "OTHER"].map((type) => <MenuItem key={type} value={type}>{enumLabel("zoneType", type)}</MenuItem>)}</Select></FormControl><FormControl fullWidth><InputLabel id="zone-access">{t("farmDetail.access")}</InputLabel><Select labelId="zone-access" label={t("farmDetail.access")} value={zoneRestricted ? "restricted" : "standard"} onChange={(event) => setZoneRestricted(event.target.value === "restricted")}><MenuItem value="standard">{t("farmDetail.accessStandard")}</MenuItem><MenuItem value="restricted">{t("farmDetail.accessRestricted")}</MenuItem></Select></FormControl><TextField select fullWidth label={t("farmDetail.zoneSector")} value={zoneSector} onChange={(event) => setZoneSector(event.target.value)} helperText={t("farmDetail.zoneSectorHelp")}><MenuItem value=""><em>{t("farmDetail.noSector")}</em></MenuItem>{(sectorsQuery.data ?? []).map((sector) => <MenuItem key={sector.id} value={sector.id}>{sector.name}</MenuItem>)}</TextField></Stack><Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap"><Button variant={drawingZone ? "contained" : "outlined"} onClick={() => { setDrawingZone(!drawingZone); setPlacingCameraId(null); }}>{drawingZone ? t("common.finishDrawing") : editingZone ? t("common.adjustBoundary") : t("common.drawZone")}</Button><Button variant="contained" disabled={createZoneMutation.isPending || updateZoneMutation.isPending} onClick={saveZone}>{editingZone ? t("farmDetail.updateZone") : t("farmDetail.saveZone")}</Button><Button variant="outlined" onClick={clearZoneDraft}>{editingZone ? t("farmDetail.cancelEdit") : t("farmDetail.clearDraft")}</Button><Typography variant="body2" color="text.secondary">{t("farmDetail.boundaryPoints", { value: draftPoints.length })}{drawingZone ? ` · ${t("farmDetail.drawingHint")}` : ""}</Typography></Stack>{zoneError ? <Alert severity="error">{zoneError}</Alert> : null}</> : <Typography color="text.secondary">{t("farmDetail.zonesReadOnly")}</Typography>}
      {zonesQuery.isError ? <Alert severity="error">{t("farmDetail.zonesError")}</Alert> : null}{(zonesQuery.data ?? []).length === 0 ? <Typography color="text.secondary">{t("farmDetail.noZones")}</Typography> : null}
      {(zonesQuery.data ?? []).map((zone) => <Stack key={zone.id} direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1} sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}><Box><Typography fontWeight={700}>{zone.name}</Typography><Typography variant="body2" color="text.secondary">{zone.code ? `${zone.code} · ` : ""}{enumLabel("zoneType", zone.zone_type)}{zone.is_restricted ? ` · ${t("farmDetail.restricted")}` : ""}{zone.sector_id && sectorName.get(zone.sector_id) ? ` · ${t("farmDetail.sectorLabel", { name: sectorName.get(zone.sector_id) })}` : ""}</Typography></Box>{canManageZones ? <Stack direction="row" spacing={1}><Button size="small" variant="outlined" onClick={() => { setPlacingCameraId(null); setEditingZone(zone); setZoneName(zone.name); setZoneType(zone.zone_type); setZoneRestricted(zone.is_restricted); setZoneSector(zone.sector_id ?? ""); setDraftPoints(geometryToPoints(zone.boundary)); setDrawingZone(true); setZoneError(""); }}>{t("farmDetail.editBoundary")}</Button><Button size="small" variant="outlined" color="error" startIcon={<DeleteOutlineIcon />} disabled={deleteZoneMutation.isPending} onClick={() => deleteZoneMutation.mutate(zone.id)}>{t("common.delete")}</Button></Stack> : null}</Stack>)}
    </Stack></Paper>
    {cameraAccess.data?.can_view || camerasAway ? <><SectionTitle icon={<VideocamOutlinedIcon color="primary" />} title={t("cameras.map.title")} />
    <FarmCamerasPanel farmId={farm.id} cameras={camerasQuery.data} zones={zonesQuery.data ?? []} canManage={Boolean(cameraAccess.data?.can_manage)} unavailable={camerasAway} placingId={placingCameraId} onPlace={startPlacing} onRemove={(id) => placeCamera.mutate({ id, position: null })} selectedId={selectedCameraId} onSelect={setSelectedCameraId} busy={placeCamera.isPending} error={placeCamera.isError ? t("cameras.map.saveError") : ""} /></> : null}
    <SectionTitle icon={<ViewQuiltOutlinedIcon color="primary" />} title={t("sectors.title")} />
    <SectorsPanel farmId={farm.id} canEdit={Boolean(farm.capabilities.can_edit_details)} />
    <SectionTitle icon={<RouterIcon color="primary" />} title={t("nav.infrastructure")} />
    <Grid container spacing={2}>{farm.lora_gateways.map((gateway) => <Grid item xs={12} md={6} key={gateway.id}><Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack direction="row" justifyContent="space-between" alignItems="center"><Box><Typography fontWeight={700}>{gateway.name}</Typography><Typography variant="body2" color="text.secondary">{t("common.gatewayId", { value: gateway.hardware_id })} · {t("common.mqttClient", { value: gateway.network_address ?? t("common.notSet") })} · {gateway.frequency_band}{gateway.latitude != null && gateway.longitude != null ? ` · ${gateway.latitude.toFixed(5)}, ${gateway.longitude.toFixed(5)}` : ""}{gateway.last_seen_at ? ` · ${t("common.seenAt", { date: formatDateTime(gateway.last_seen_at) })}` : ""}</Typography></Box><Chip label={enumLabel("deviceStatus", gateway.status)} color={gateway.status === "online" ? "success" : "warning"} size="small" /></Stack></Paper></Grid>)}</Grid>
    <SectionTitle icon={<PeopleIcon color="primary" />} title={t("farmDetail.farmUsers")} />
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack spacing={1.5}>{farm.capabilities.can_manage_users ? <><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography color="text.secondary">{t("farmDetail.manageMembers")}</Typography><Button variant="outlined" onClick={() => navigate("/users")}>{t("users.title")}</Button></Stack>{membersQuery.isPending ? <CircularProgress size={24} /> : null}{membersQuery.isError ? <Alert severity="error">{t("farmDetail.membersError")}</Alert> : null}{membersQuery.data?.map((member) => <Stack key={member.user_id} direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1} sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}><Box><Typography fontWeight={700}>{member.full_name}</Typography><Typography variant="body2" color="text.secondary">{member.email}</Typography></Box><Chip label={enumLabel("role", member.role_name)} color="primary" variant="outlined" size="small" /></Stack>)}</> : <Typography color="text.secondary">{t("farmDetail.teamManagedByOwner")}</Typography>}</Stack></Paper>
    {farm.capabilities.can_edit_details ? <><SectionTitle icon={<NotificationsActiveOutlinedIcon color="primary" />} title={t("notifications.settings.title")} /><NotificationSettingsPanel farmId={farm.id} /></> : null}
  </Stack></Container>;
}

function CenteredState({ children }: { children: ReactNode }) { return <Container maxWidth="sm" sx={{ py: 8 }}><Stack spacing={2} alignItems="center">{children}</Stack></Container>; }
function SummaryCard({ label, value }: { label: string; value: string | number }) { return <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Typography color="text.secondary" variant="body2">{label}</Typography><Typography variant="h4" sx={{ mt: 1 }}>{value}</Typography></Paper>; }
function SectionTitle({ icon, title }: { icon: ReactNode; title: string }) { return <Stack direction="row" spacing={1} alignItems="center">{icon}<Typography variant="h5">{title}</Typography></Stack>; }
