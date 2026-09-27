import ChildFriendlyIcon from "@mui/icons-material/ChildFriendly";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import RouteIcon from "@mui/icons-material/Route";
import SensorsIcon from "@mui/icons-material/Sensors";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, CircularProgress, Container, Grid, Paper, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { getAnimal, getAnimalLocationHistory, getAnimalMeasurements, getAnimalRouteHistory, getCurrentAnimalLocation, getDeviceReceptions } from "../api/livestockApi";
import { BackIcon } from "../components/BackIcon";
import { AnimalTrackingMap } from "../components/map/AnimalTrackingMap";
import { EditAnimalDialog } from "../features/animals/EditAnimalDialog";
import { FamilyTree } from "../features/animals/FamilyTree";
import { AnimalDocuments } from "../features/documents/AnimalDocuments";
import { AnimalHerdStatus } from "../features/animals/AnimalHerdStatus";
import { AnimalRecordSections } from "../features/animals/AnimalRecordSections";
import { getFarm } from "../api/farmApi";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";

export function AnimalDetailPage() {
  const { t } = useTranslation();
  const { formatDateTime, formatDate, formatAge, enumLabel, breedLabel } = useFormatters();
  const { animalId } = useParams<{ animalId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const animalQuery = useQuery({ queryKey: ["animal", animalId], queryFn: () => getAnimal(animalId ?? ""), enabled: Boolean(animalId) });
  // The farm's capabilities say what this account may do with the animal.
  const farmQuery = useQuery({ queryKey: ["farm", animalQuery.data?.farm_id], queryFn: () => getFarm(animalQuery.data?.farm_id ?? ""), enabled: Boolean(animalQuery.data?.farm_id) });
  const currentLocationQuery = useQuery({ queryKey: ["animal-location", animalId], queryFn: () => getCurrentAnimalLocation(animalId ?? ""), enabled: Boolean(animalId) });
  const historyQuery = useQuery({ queryKey: ["animal-location-history", animalId], queryFn: () => getAnimalLocationHistory(animalId ?? ""), enabled: Boolean(animalId) });
  const routesQuery = useQuery({ queryKey: ["animal-route-history", animalId], queryFn: () => getAnimalRouteHistory(animalId ?? ""), enabled: Boolean(animalId) });
  const measurementsQuery = useQuery({ queryKey: ["animal-measurements", animalId], queryFn: () => getAnimalMeasurements(animalId ?? ""), enabled: Boolean(animalId) });
  const administrator = Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"));
  const canManage = Boolean(user?.is_superuser || user?.roles.some((role) => ["SYSTEM_ADMIN", "FARM_OWNER", "FARM_MANAGER"].includes(role.name)));
  const [editing, setEditing] = useState(false);
  const deviceId = animalQuery.data?.esp32_device?.id;
  const receptionsQuery = useQuery({ queryKey: ["device-receptions", deviceId], queryFn: () => getDeviceReceptions(deviceId ?? ""), enabled: Boolean(administrator && deviceId) });

  if (animalQuery.isPending) return <Container sx={{ py: 8 }}><CircularProgress aria-label={t("animalDetail.loading")} /></Container>;
  if (animalQuery.isError || !animalQuery.data) return <Container sx={{ py: 8 }}><Stack spacing={2}><Alert severity="error">{t("animalDetail.notFound")}</Alert><Button variant="text" onClick={() => navigate("/records")}>{t("common.backToAnimals")}</Button></Stack></Container>;

  const animal = animalQuery.data;
  const history = historyQuery.data ?? [];
  const location = currentLocationQuery.data ?? null;
  // Un ancêtre « hors ferme » n'est connu que pour la généalogie : pas de collier, de carte ni de capteurs.
  const offFarm = animal.origin === "ANCESTOR";

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box><Button variant="text" startIcon={<BackIcon />} onClick={() => navigate("/records")}>{t("common.backToAnimals")}</Button><Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1} sx={{ mt: 1 }}><Box><Typography variant="h4">{animal.name ?? animal.ear_tag}</Typography><Typography color="text.secondary">{animal.ear_tag} · {enumLabel("species", animal.species)}{animal.sex ? ` · ${enumLabel("sex", animal.sex)}` : ""}{animal.breed ? ` · ${breedLabel(animal.breed)}` : ""}</Typography></Box><Stack direction="row" spacing={1} alignItems="flex-start" useFlexGap flexWrap="wrap">{offFarm ? <Chip label={t("pedigree.offFarm")} variant="outlined" /> : <Chip label={enumLabel("animalStatus", animal.status)} color={animal.status === "ACTIVE" ? "success" : "warning"} />}{animal.origin === "BORN_ON_FARM" ? <Chip label={enumLabel("origin", animal.origin)} color="success" variant="outlined" /> : null}</Stack></Stack>{canManage ? <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 2 }}><Button variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => setEditing(true)}>{t("editAnimal.button")}</Button>{animal.sex === "FEMALE" && !offFarm ? <Button variant="contained" startIcon={<ChildFriendlyIcon />} onClick={() => navigate(`/animals/births/new?mother=${animal.id}`)}>{t("animals.declareBirth")}</Button> : null}</Stack> : null}</Box>
        {editing ? <EditAnimalDialog animal={animal} open={editing} onClose={() => setEditing(false)} /> : null}
        {offFarm ? <Stat label={t("animals.birthDate")} value={animal.birth_date ? `${formatDate(animal.birth_date)} · ${formatAge(animal.birth_date)}` : t("common.birthDateUnknown")} /> : <Grid container spacing={2}><Grid item xs={12} sm={6} md={3}><Stat label={t("animals.birthDate")} value={animal.birth_date ? `${formatDate(animal.birth_date)} · ${formatAge(animal.birth_date)}` : t("common.birthDateUnknown")} /></Grid><Grid item xs={12} sm={6} md={3}><Stat label={t("animalDetail.esp32")} value={animal.esp32_device?.device_identifier ?? t("common.notAssigned")} /></Grid><Grid item xs={12} sm={6} md={3}><Stat label={t("animalDetail.battery")} value={animal.esp32_device?.battery_level == null ? t("animalDetail.noTelemetry") : t("common.percent", { value: animal.esp32_device.battery_level })} /></Grid><Grid item xs={12} sm={6} md={3}><Stat label={t("animalDetail.lastContact")} value={animal.esp32_device?.last_seen_at ? formatDateTime(animal.esp32_device.last_seen_at) : t("common.never")} /></Grid></Grid>}
        <FamilyTree animalId={animal.id} />
        {offFarm ? null : <AnimalHerdStatus animal={animal} canRecordMovements={Boolean(farmQuery.data?.capabilities.can_manage_animals)} canDelete={Boolean(farmQuery.data?.capabilities.can_edit_details)} />}
        {offFarm ? null : <AnimalRecordSections animal={animal} />}
        {offFarm ? null : <AnimalDocuments animalId={animal.id} />}
        {offFarm ? null : <>
        <Paper elevation={0} sx={{ overflow: "hidden", border: 1, borderColor: "divider" }}><AnimalTrackingMap currentLocation={location} history={history} /></Paper>
        {location ? <Typography color="text.secondary">{t("animalDetail.latestPosition", { lat: location.latitude.toFixed(6), lon: location.longitude.toFixed(6), date: formatDateTime(location.measured_at) })}</Typography> : <Alert severity="info">{t("animalDetail.noLocation")}</Alert>}
        <Stack direction="row" spacing={1} alignItems="center"><SensorsIcon color="primary" /><Typography variant="h5">{t("animalDetail.sensorReadings")}</Typography></Stack>
        {measurementsQuery.isError ? <Alert severity="error">{t("animalDetail.sensorError")}</Alert> : null}
        <Grid container spacing={2}>{(measurementsQuery.data ?? []).slice(0, 8).map((measurement) => <Grid item xs={12} sm={6} md={3} key={measurement.id}><Paper elevation={0} sx={{ p: 2, border: 1, borderColor: "divider" }}><Typography color="text.secondary" variant="body2">{enumLabel("measurementType", measurement.measurement_type)}</Typography><Typography variant="h6" sx={{ mt: 0.75 }}>{measurement.numeric_value ?? measurement.text_value ?? "—"} {measurement.unit ?? ""}</Typography><Typography variant="caption" color="text.secondary">{formatDateTime(measurement.measured_at)}</Typography></Paper></Grid>)}</Grid>
        {(measurementsQuery.data ?? []).length === 0 && !measurementsQuery.isPending ? <Typography color="text.secondary">{t("animalDetail.noMeasurements")}</Typography> : null}
        <Stack direction="row" spacing={1} alignItems="center"><RouteIcon color="primary" /><Typography variant="h5">{t("animalDetail.routeHistory")}</Typography></Stack>
        {routesQuery.isError ? <Alert severity="error">{t("animalDetail.routeError")}</Alert> : null}
        {(routesQuery.data ?? []).map((route) => <Paper key={route.id} elevation={0} sx={{ p: 2, border: 1, borderColor: "divider" }}><Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1}><Box><Typography fontWeight={700}>{route.is_current ? t("animalDetail.currentRoute") : t("animalDetail.previousRoute")}</Typography><Typography variant="body2" color="text.secondary">{t("common.loraGatewayShort", { id: route.lora_gateway_id.slice(0, 8) })}</Typography></Box><Typography variant="body2" color="text.secondary">{t("animalDetail.routeStats", { packets: route.message_count, rssi: route.average_rssi ?? "—", snr: route.average_snr ?? "—" })}</Typography></Stack></Paper>)}
        {(routesQuery.data ?? []).length === 0 ? <Stack direction="row" spacing={1} alignItems="center"><SensorsIcon color="disabled" /><Typography color="text.secondary">{t("animalDetail.noRoute")}</Typography></Stack> : null}
        {administrator ? <><Stack direction="row" spacing={1} alignItems="center"><SensorsIcon color="primary" /><Typography variant="h5">{t("animalDetail.packetLog")}</Typography></Stack>{receptionsQuery.isError ? <Alert severity="error">{t("animalDetail.packetError")}</Alert> : null}{(receptionsQuery.data ?? []).slice(0, 20).map((reception) => <Paper key={reception.id} elevation={0} sx={{ p: 2, border: 1, borderColor: "divider" }}><Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1}><Box><Typography fontWeight={700}>{reception.message_type} · {reception.message_identifier}</Typography><Typography variant="body2" color="text.secondary">{t("common.loraGatewayShort", { id: reception.lora_gateway_id.slice(0, 8) })}</Typography></Box><Typography variant="body2" color="text.secondary">{t("animalDetail.packetStats", { rssi: reception.signal_strength ?? "—", snr: reception.signal_to_noise_ratio ?? "—", date: formatDateTime(reception.received_at) })}</Typography></Stack></Paper>)}{(receptionsQuery.data ?? []).length === 0 && !receptionsQuery.isPending ? <Typography color="text.secondary">{t("animalDetail.noPackets")}</Typography> : null}</> : null}
        </>}
      </Stack>
    </Container>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}><Typography color="text.secondary" variant="body2">{label}</Typography><Typography sx={{ mt: 1 }} fontWeight={700}>{value}</Typography></Paper>;
}
