import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import AgricultureIcon from "@mui/icons-material/Agriculture";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import PlaceOutlinedIcon from "@mui/icons-material/PlaceOutlined";
import SearchIcon from "@mui/icons-material/Search";
import RouterIcon from "@mui/icons-material/Router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip, CircularProgress, Container, FormControl, FormControlLabel, Grid, IconButton, InputAdornment, InputLabel, MenuItem, Paper, Select, Stack, Switch, TextField, Typography } from "@mui/material";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";

import { createLoRaNode, getLoRaNodes } from "../api/infrastructureApi";
import { getFarms, getFarmsIncludingArchived, getInfrastructure } from "../api/operationsApi";
import { FarmBoundariesMap } from "../components/map/FarmBoundariesMap";
import { translateMetricDetail, translateMetricLabel } from "../i18n/backendText";
import { useFormatters } from "../i18n/format";
import { CloudSyncPanel } from "../features/infrastructure/CloudSyncPanel";
import { ConnectedDevicesPanel } from "../features/infrastructure/ConnectedDevicesPanel";
import { FarmSitePanel } from "../features/infrastructure/FarmSitePanel";
import { useAuthStore } from "../store/authStore";
import type { DeviceStatus, NewLoRaNode } from "../types/infrastructure";
import type { Farm, InfrastructureSummary } from "../types/operations";

type SectionKey = "farms" | "infrastructure";
type OperationsResponse = Farm[] | InfrastructureSummary;

const sectionMeta = {
  farms: { icon: <AgricultureIcon color="primary" /> },
  infrastructure: { icon: <RouterIcon color="primary" /> },
};
const deviceStatuses: DeviceStatus[] = ["online", "offline", "maintenance", "disabled", "unknown"];

function isAdministrator(user: ReturnType<typeof useAuthStore.getState>["user"]) {
  return Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"));
}

export function OperationsSectionPage({ section }: { section: SectionKey }) {
  const { t } = useTranslation();
  const [showArchived, setShowArchived] = useState(false);
  const sectionQuery = useQuery<OperationsResponse>({
    queryKey: ["operations", section, showArchived],
    queryFn: async (): Promise<OperationsResponse> => section === "farms" ? (showArchived ? getFarmsIncludingArchived() : getFarms()) : getInfrastructure(),
  });
  const meta = sectionMeta[section];
  return <Container maxWidth="xl" sx={{ py: 4 }}><Stack spacing={3}>
    <Box><Stack direction="row" spacing={1} alignItems="center">{meta.icon}<Typography variant="h4" component="h1">{t(`${section}.title`)}</Typography></Stack><Typography color="text.secondary" sx={{ mt: 1 }}>{t(`${section}.description`)}</Typography></Box>
    {sectionQuery.isPending ? <CircularProgress aria-label={t(`${section}.loading`)} /> : null}
    {sectionQuery.isError ? <Alert severity="error">{t(`${section}.loadError`)}</Alert> : null}
    {section === "farms" && sectionQuery.data ? <FarmSection farms={sectionQuery.data as Farm[]} showArchived={showArchived} onShowArchivedChange={setShowArchived} /> : null}
    {section === "infrastructure" && sectionQuery.data ? <InfrastructureSection summary={sectionQuery.data as InfrastructureSummary} /> : null}
  </Stack></Container>;
}

function MetricCards({ metrics }: { metrics: Array<{ label: string; value: string; detail: string }> }) {
  const { t } = useTranslation();
  return <Grid container spacing={2}>{metrics.map((metric) => <Grid item xs={12} md={4} key={metric.label}><Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Typography color="text.secondary" variant="body2">{translateMetricLabel(t, metric.label)}</Typography><Typography variant="h4" sx={{ mt: 1 }}>{metric.value}</Typography><Typography color="text.secondary" variant="body2" sx={{ mt: 1 }}>{translateMetricDetail(t, metric.detail)}</Typography></Paper></Grid>)}</Grid>;
}

/** Lower case and without accents: « Béja » is found by « beja ». */
const searchable = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function FarmSection({ farms, showArchived, onShowArchivedChange }: { farms: Farm[]; showArchived: boolean; onShowArchivedChange: (value: boolean) => void }) {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const navigate = useNavigate();
  const administrator = isAdministrator(useAuthStore((state) => state.user));
  const [search, setSearch] = useState("");
  // The farm shown on the map (its icon in the list, or its outline on the map).
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const words = searchable(search).split(/\s+/).filter(Boolean);
  const shown = farms.filter((farm) => {
    const text = searchable([farm.name, farm.code, farm.owner_name, farm.city].join(" "));
    return words.every((word) => text.includes(word));
  });
  const showOnMap = (farmId: string) => {
    setSelectedId(farmId);
    mapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return <Stack spacing={2}>
    {administrator ? <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1}><FormControlLabel control={<Switch checked={showArchived} onChange={(event) => onShowArchivedChange(event.target.checked)} />} label={t("farms.showArchived")} /><Button variant="contained" onClick={() => navigate("/farms/new")}>{t("farms.create")}</Button></Stack> : null}
    {farms.length > 0 ? <TextField value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("farms.searchPlaceholder")} inputProps={{ "aria-label": t("farms.search") }} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }} fullWidth /> : null}
    {shown.length > 0 ? <Paper ref={mapRef} elevation={0} sx={{ overflow: "hidden", border: 1, borderColor: "divider", scrollMarginTop: 96 }}><FarmBoundariesMap farms={shown} selectedId={selectedId} onSelect={setSelectedId} /></Paper> : null}
    {farms.length > 0 && shown.length === 0 ? <Alert severity="info">{t("farms.noMatch", { search: search.trim() })}</Alert> : null}
    {shown.map((farm) => <Paper key={farm.id} elevation={0} sx={{ p: 2.5, border: 1, opacity: farm.status === "archived" ? 0.75 : 1, borderColor: selectedId === farm.id ? "warning.main" : "divider", "&:hover": { borderColor: "primary.main" } }}><Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1.5}><Stack direction="row" spacing={1} alignItems="flex-start"><IconButton onClick={() => showOnMap(farm.id)} aria-label={t("farms.showOnMap", { name: farm.name })} title={t("farms.showOnMap", { name: farm.name })} color={selectedId === farm.id ? "warning" : "primary"} sx={{ width: 44, height: 44, border: 1, borderColor: selectedId === farm.id ? "warning.main" : "divider" }}><PlaceOutlinedIcon /></IconButton><Box><Typography variant="h6">{farm.name}</Typography><Typography color="text.secondary">{farm.code} · {farm.owner_name ?? t("farms.noOwner")}</Typography><Stack direction="row" spacing={1} sx={{ mt: 1 }}><Chip label={t("common.loraCount", { value: farm.lora_gateway_count })} size="small" variant="outlined" /><Chip label={t("common.zoneCount", { value: farm.zone_count })} size="small" variant="outlined" /></Stack></Box></Stack><Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap"><Chip label={enumLabel("farmStatus", farm.status)} color={farm.status === "active" ? "success" : "default"} size="small" />{administrator ? <Button variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => navigate(`/farms/${farm.id}/modifier`)} sx={{ minHeight: 44 }}>{t("farms.edit")}</Button> : null}<Button variant="contained" component={RouterLink} to={`/farms/${farm.id}`} sx={{ minHeight: 44 }}>{t("farms.open")}</Button></Stack></Stack></Paper>)}
    {farms.length === 0 ? <Alert severity="info">{t("farms.empty")}</Alert> : null}
  </Stack>;
}

function InfrastructureSection({ summary }: { summary: InfrastructureSummary }) {
  const { t } = useTranslation();
  const { formatDateTime, enumLabel } = useFormatters();
  const administrator = isAdministrator(useAuthStore((state) => state.user));
  const queryClient = useQueryClient();
  const [farmId, setFarmId] = useState("");
  const [loraName, setLoraName] = useState("");
  const [hardwareId, setHardwareId] = useState("");
  const [networkAddress, setNetworkAddress] = useState("");
  const [firmwareVersion, setFirmwareVersion] = useState("");
  const [ipAddress, setIpAddress] = useState("");
  const [frequencyBand, setFrequencyBand] = useState<NewLoRaNode["frequency_band"]>("EU868");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [loraStatus, setLoraStatus] = useState<DeviceStatus>("offline");
  const nodesQuery = useQuery({ queryKey: ["lora-nodes"], queryFn: getLoRaNodes });
  const farmsQuery = useQuery({ queryKey: ["operations", "farms"], queryFn: getFarms, enabled: administrator });
  const refreshInfrastructure = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["lora-nodes"] }), queryClient.invalidateQueries({ queryKey: ["operations", "infrastructure"] })]);
  const createNodeMutation = useMutation({ mutationFn: createLoRaNode, onSuccess: () => { setLoraName(""); setHardwareId(""); setNetworkAddress(""); setFirmwareVersion(""); setIpAddress(""); setLatitude(""); setLongitude(""); void refreshInfrastructure(); } });
  const farmNames = new Map((farmsQuery.data ?? []).map((farm) => [farm.id, farm.name]));

  return <Stack spacing={3}>
    <FarmSitePanel />
    <CloudSyncPanel />
    <ConnectedDevicesPanel />
    {/* The LoRa gateways: not used by the prototype (collars over WiFi), kept for the Raspberry Pi. */}
    <Accordion disableGutters elevation={0} sx={{ border: 1, borderColor: "divider", "&::before": { display: "none" } }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ minHeight: 56 }}>
        <Box><Typography variant="h6" component="h2">{t("infrastructure.loraTitle")}</Typography><Typography variant="body2" color="text.secondary">{t("infrastructure.loraLater")}</Typography></Box>
      </AccordionSummary>
      <AccordionDetails><Stack spacing={3}>
    <MetricCards metrics={summary.metrics} />
    {administrator ? <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack spacing={2.5}>
      <Box><Typography variant="h6">{t("infrastructure.registerTitle")}</Typography><Typography variant="body2" color="text.secondary">{t("infrastructure.registerDescription")}</Typography></Box>
      <Box component="form" onSubmit={(event) => { event.preventDefault(); if (!farmId || !loraName.trim() || !hardwareId.trim() || !networkAddress.trim() || !firmwareVersion.trim() || latitude === "" || longitude === "") return; const payload: NewLoRaNode = { farm_id: farmId, name: loraName.trim(), hardware_id: hardwareId.trim(), network_address: networkAddress.trim(), frequency_band: frequencyBand, communication_protocol: "MQTT", firmware_version: firmwareVersion.trim(), ip_address: ipAddress.trim() || undefined, latitude: Number(latitude), longitude: Number(longitude), status: loraStatus }; createNodeMutation.mutate(payload); }}>
        <Grid container spacing={1.5}>
          <Grid item xs={12} md={4}><FormControl fullWidth required><InputLabel id="new-lora-farm">{t("common.farm")}</InputLabel><Select labelId="new-lora-farm" label={t("common.farm")} value={farmId} onChange={(event) => setFarmId(event.target.value)}>{(farmsQuery.data ?? []).map((farm) => <MenuItem key={farm.id} value={farm.id}>{farm.name}</MenuItem>)}</Select></FormControl></Grid>
          <Grid item xs={12} md={4}><TextField label={t("common.gatewayName")} value={loraName} onChange={(event) => setLoraName(event.target.value)} required fullWidth /></Grid>
          <Grid item xs={12} md={4}><TextField label={t("common.printedGatewayId")} value={hardwareId} onChange={(event) => setHardwareId(event.target.value)} required fullWidth /></Grid>
          <Grid item xs={12} md={4}><TextField label={t("common.mqttClientName")} value={networkAddress} onChange={(event) => setNetworkAddress(event.target.value)} required fullWidth /></Grid>
          <Grid item xs={12} md={4}><TextField label={t("common.firmwareVersion")} value={firmwareVersion} onChange={(event) => setFirmwareVersion(event.target.value)} required fullWidth /></Grid>
          <Grid item xs={12} md={4}><TextField label={t("common.localIpOptional")} value={ipAddress} onChange={(event) => setIpAddress(event.target.value)} fullWidth /></Grid>
          <Grid item xs={12} md={3}><FormControl fullWidth required><InputLabel id="lora-band">{t("common.radioBand")}</InputLabel><Select labelId="lora-band" label={t("common.radioBand")} value={frequencyBand} onChange={(event) => setFrequencyBand(event.target.value as NewLoRaNode["frequency_band"])}>{["EU868", "US915", "AS923", "OTHER"].map((band) => <MenuItem key={band} value={band}>{band}</MenuItem>)}</Select></FormControl></Grid>
          <Grid item xs={12} md={3}><TextField label={t("common.latitude")} type="number" value={latitude} onChange={(event) => setLatitude(event.target.value)} inputProps={{ min: -90, max: 90, step: "any" }} required fullWidth /></Grid>
          <Grid item xs={12} md={3}><TextField label={t("common.longitude")} type="number" value={longitude} onChange={(event) => setLongitude(event.target.value)} inputProps={{ min: -180, max: 180, step: "any" }} required fullWidth /></Grid>
          <Grid item xs={12} md={3}><FormControl fullWidth><InputLabel id="lora-status">{t("common.status")}</InputLabel><Select labelId="lora-status" label={t("common.status")} value={loraStatus} onChange={(event) => setLoraStatus(event.target.value as DeviceStatus)}>{deviceStatuses.map((status) => <MenuItem key={status} value={status}>{enumLabel("deviceStatus", status)}</MenuItem>)}</Select></FormControl></Grid>
          <Grid item xs={12}><Button type="submit" variant="contained" disabled={createNodeMutation.isPending}>{t("infrastructure.addGateway")}</Button></Grid>
        </Grid>
      </Box>
      {createNodeMutation.isError ? <Alert severity="error">{t("infrastructure.registerError")}</Alert> : null}
    </Stack></Paper> : null}
    {nodesQuery.isPending ? <CircularProgress size={24} /> : null}
    {nodesQuery.isError ? <Alert severity="error">{t("infrastructure.gatewaysError")}</Alert> : null}
    <Stack spacing={1.5}>{(nodesQuery.data ?? []).map((node) => <Paper key={node.id} elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack spacing={1.5}><Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1}><Box><Typography fontWeight={700}>{node.name}</Typography><Typography color="text.secondary" variant="body2">{farmNames.get(node.farm_id) ?? t("infrastructure.assignedFarm")} · {node.frequency_band}</Typography></Box><Chip label={enumLabel("deviceStatus", node.status)} color={node.status === "online" ? "success" : "warning"} size="small" /></Stack><Typography variant="body2" color="text.secondary">{t("common.gatewayId", { value: node.hardware_id })} · {t("common.mqttClient", { value: node.network_address ?? t("common.notSet") })} · {t("common.firmware", { value: node.firmware_version ?? t("common.notSet") })}{node.last_seen_at ? ` · ${t("common.seenAt", { date: formatDateTime(node.last_seen_at) })}` : ""}</Typography></Stack></Paper>)}
      {(nodesQuery.data ?? []).length === 0 && !nodesQuery.isPending ? <Alert severity="info">{t("infrastructure.empty")}</Alert> : null}
    </Stack>
      </Stack></AccordionDetails>
    </Accordion>
  </Stack>;
}

