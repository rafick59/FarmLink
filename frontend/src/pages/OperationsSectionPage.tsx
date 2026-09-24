import AgricultureIcon from "@mui/icons-material/Agriculture";
import RouterIcon from "@mui/icons-material/Router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, CircularProgress, Container, FormControl, Grid, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { createLoRaNode, getLoRaNodes } from "../api/infrastructureApi";
import { getFarms, getInfrastructure } from "../api/operationsApi";
import { FarmBoundariesMap } from "../components/map/FarmBoundariesMap";
import { useAuthStore } from "../store/authStore";
import type { DeviceStatus, NewLoRaNode } from "../types/infrastructure";
import type { Farm, InfrastructureSummary } from "../types/operations";

type SectionKey = "farms" | "infrastructure";
type OperationsResponse = Farm[] | InfrastructureSummary;

const sectionMeta = {
  farms: { title: "Farms", description: "View farm boundaries, zones, and coverage.", icon: <AgricultureIcon color="primary" /> },
  infrastructure: { title: "Infrastructure", description: "Manage LoRa gateways across your farms.", icon: <RouterIcon color="primary" /> },
};
const deviceStatuses: DeviceStatus[] = ["online", "offline", "maintenance", "disabled", "unknown"];

function isAdministrator(user: ReturnType<typeof useAuthStore.getState>["user"]) {
  return Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"));
}

export function OperationsSectionPage({ section }: { section: SectionKey }) {
  const sectionQuery = useQuery<OperationsResponse>({
    queryKey: ["operations", section],
    queryFn: async (): Promise<OperationsResponse> => section === "farms" ? getFarms() : getInfrastructure(),
  });
  const meta = sectionMeta[section];
  return <Container maxWidth="xl" sx={{ py: 4 }}><Stack spacing={3}>
    <Box><Stack direction="row" spacing={1} alignItems="center">{meta.icon}<Typography variant="h4" component="h1">{meta.title}</Typography></Stack><Typography color="text.secondary" sx={{ mt: 1 }}>{meta.description}</Typography></Box>
    {sectionQuery.isPending ? <CircularProgress aria-label={`Loading ${meta.title.toLowerCase()}`} /> : null}
    {sectionQuery.isError ? <Alert severity="error">Unable to load {meta.title.toLowerCase()}.</Alert> : null}
    {section === "farms" && sectionQuery.data ? <FarmSection farms={sectionQuery.data as Farm[]} /> : null}
    {section === "infrastructure" && sectionQuery.data ? <InfrastructureSection summary={sectionQuery.data as InfrastructureSummary} /> : null}
  </Stack></Container>;
}

function MetricCards({ metrics }: { metrics: Array<{ label: string; value: string; detail: string }> }) {
  return <Grid container spacing={2}>{metrics.map((metric) => <Grid item xs={12} md={4} key={metric.label}><Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Typography color="text.secondary" variant="body2">{metric.label}</Typography><Typography variant="h4" sx={{ mt: 1 }}>{metric.value}</Typography><Typography color="text.secondary" variant="body2" sx={{ mt: 1 }}>{metric.detail}</Typography></Paper></Grid>)}</Grid>;
}

function FarmSection({ farms }: { farms: Farm[] }) {
  const navigate = useNavigate();
  const administrator = isAdministrator(useAuthStore((state) => state.user));
  return <Stack spacing={2}>
    {administrator ? <Stack direction="row" justifyContent="flex-end"><Button variant="contained" onClick={() => navigate("/farms/new")}>Create farm</Button></Stack> : null}
    {farms.length > 0 ? <Paper elevation={0} sx={{ overflow: "hidden", border: 1, borderColor: "divider" }}><FarmBoundariesMap farms={farms} /></Paper> : null}
    {farms.map((farm) => <Paper key={farm.id} elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider", cursor: "pointer" }} onClick={() => navigate(`/farms/${farm.id}`)}><Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1}><Box><Typography variant="h6">{farm.name}</Typography><Typography color="text.secondary">{farm.code} · {farm.owner_name ?? "No owner assigned"}</Typography><Stack direction="row" spacing={1} sx={{ mt: 1 }}><Chip label={`${farm.lora_gateway_count} LoRa`} size="small" variant="outlined" /><Chip label={`${farm.zone_count} zones`} size="small" variant="outlined" /></Stack></Box><Stack direction="row" spacing={1} alignItems="center"><Typography variant="body2" color="primary">Open farm</Typography><Chip label={farm.status} color={farm.status === "active" ? "success" : "default"} size="small" /></Stack></Stack></Paper>)}
    {farms.length === 0 ? <Alert severity="info">No farms have been recorded yet.</Alert> : null}
  </Stack>;
}

function InfrastructureSection({ summary }: { summary: InfrastructureSummary }) {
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
    <MetricCards metrics={summary.metrics} />
    {administrator ? <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack spacing={2.5}>
      <Box><Typography variant="h6">Register a LoRa gateway</Typography><Typography variant="body2" color="text.secondary">Use the identity and network settings configured on the physical gateway. FarmPulse creates its database code automatically.</Typography></Box>
      <Box component="form" onSubmit={(event) => { event.preventDefault(); if (!farmId || !loraName.trim() || !hardwareId.trim() || !networkAddress.trim() || !firmwareVersion.trim() || latitude === "" || longitude === "") return; const payload: NewLoRaNode = { farm_id: farmId, name: loraName.trim(), hardware_id: hardwareId.trim(), network_address: networkAddress.trim(), frequency_band: frequencyBand, communication_protocol: "MQTT", firmware_version: firmwareVersion.trim(), ip_address: ipAddress.trim() || undefined, latitude: Number(latitude), longitude: Number(longitude), status: loraStatus }; createNodeMutation.mutate(payload); }}>
        <Grid container spacing={1.5}>
          <Grid item xs={12} md={4}><FormControl fullWidth required><InputLabel id="new-lora-farm">Farm</InputLabel><Select labelId="new-lora-farm" label="Farm" value={farmId} onChange={(event) => setFarmId(event.target.value)}>{(farmsQuery.data ?? []).map((farm) => <MenuItem key={farm.id} value={farm.id}>{farm.name}</MenuItem>)}</Select></FormControl></Grid>
          <Grid item xs={12} md={4}><TextField label="Gateway name" value={loraName} onChange={(event) => setLoraName(event.target.value)} required fullWidth /></Grid>
          <Grid item xs={12} md={4}><TextField label="Printed gateway ID / EUI" value={hardwareId} onChange={(event) => setHardwareId(event.target.value)} required fullWidth /></Grid>
          <Grid item xs={12} md={4}><TextField label="MQTT client name" value={networkAddress} onChange={(event) => setNetworkAddress(event.target.value)} required fullWidth /></Grid>
          <Grid item xs={12} md={4}><TextField label="Firmware version" value={firmwareVersion} onChange={(event) => setFirmwareVersion(event.target.value)} required fullWidth /></Grid>
          <Grid item xs={12} md={4}><TextField label="Local IP address (optional)" value={ipAddress} onChange={(event) => setIpAddress(event.target.value)} fullWidth /></Grid>
          <Grid item xs={12} md={3}><FormControl fullWidth required><InputLabel id="lora-band">Radio band</InputLabel><Select labelId="lora-band" label="Radio band" value={frequencyBand} onChange={(event) => setFrequencyBand(event.target.value as NewLoRaNode["frequency_band"])}>{["EU868", "US915", "AS923", "OTHER"].map((band) => <MenuItem key={band} value={band}>{band}</MenuItem>)}</Select></FormControl></Grid>
          <Grid item xs={12} md={3}><TextField label="Latitude" type="number" value={latitude} onChange={(event) => setLatitude(event.target.value)} inputProps={{ min: -90, max: 90, step: "any" }} required fullWidth /></Grid>
          <Grid item xs={12} md={3}><TextField label="Longitude" type="number" value={longitude} onChange={(event) => setLongitude(event.target.value)} inputProps={{ min: -180, max: 180, step: "any" }} required fullWidth /></Grid>
          <Grid item xs={12} md={3}><FormControl fullWidth><InputLabel id="lora-status">Status</InputLabel><Select labelId="lora-status" label="Status" value={loraStatus} onChange={(event) => setLoraStatus(event.target.value as DeviceStatus)}>{deviceStatuses.map((status) => <MenuItem key={status} value={status}>{status}</MenuItem>)}</Select></FormControl></Grid>
          <Grid item xs={12}><Button type="submit" variant="contained" disabled={createNodeMutation.isPending}>Add gateway</Button></Grid>
        </Grid>
      </Box>
      {createNodeMutation.isError ? <Alert severity="error">The gateway could not be registered. Check the selected farm and try again.</Alert> : null}
    </Stack></Paper> : null}
    {nodesQuery.isPending ? <CircularProgress size={24} /> : null}
    {nodesQuery.isError ? <Alert severity="error">Unable to load the LoRa gateways.</Alert> : null}
    <Stack spacing={1.5}>{(nodesQuery.data ?? []).map((node) => <Paper key={node.id} elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Stack spacing={1.5}><Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1}><Box><Typography fontWeight={700}>{node.name}</Typography><Typography color="text.secondary" variant="body2">{farmNames.get(node.farm_id) ?? "Assigned farm"} · {node.frequency_band}</Typography></Box><Chip label={node.status} color={node.status === "online" ? "success" : "warning"} size="small" /></Stack><Typography variant="body2" color="text.secondary">Gateway ID: {node.hardware_id} · MQTT client: {node.network_address ?? "Not set"} · Firmware: {node.firmware_version ?? "Not set"}{node.last_seen_at ? ` · seen ${new Date(node.last_seen_at).toLocaleString()}` : ""}.</Typography></Stack></Paper>)}
      {(nodesQuery.data ?? []).length === 0 && !nodesQuery.isPending ? <Alert severity="info">No LoRa infrastructure is registered for your farms.</Alert> : null}
    </Stack>
  </Stack>;
}
