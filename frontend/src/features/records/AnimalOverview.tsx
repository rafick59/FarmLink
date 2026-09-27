import RouteIcon from "@mui/icons-material/Route";
import SensorsIcon from "@mui/icons-material/Sensors";
import { useQuery } from "@tanstack/react-query";
import { Alert, Grid, Paper, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { getFarm } from "../../api/farmApi";
import {
  getAnimalLocationHistory,
  getAnimalMeasurements,
  getAnimalRouteHistory,
  getCurrentAnimalLocation,
  getDeviceReceptions,
} from "../../api/livestockApi";
import { AnimalTrackingMap } from "../../components/map/AnimalTrackingMap";
import { useFormatters } from "../../i18n/format";
import { useAuthStore } from "../../store/authStore";
import type { Animal } from "../../types/livestock";
import { AnimalHerdStatus } from "../animals/AnimalHerdStatus";
import { FamilyTree } from "../animals/FamilyTree";
import { isAdministrator } from "../authentication/access";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
      <Typography color="text.secondary" variant="body2">
        {label}
      </Typography>
      <Typography sx={{ mt: 1 }} fontWeight={700}>
        {value}
      </Typography>
    </Paper>
  );
}

/** The animal's own record: identity, lineage, herd movements, collar and sensors. */
export function AnimalOverview({ animal }: { animal: Animal }) {
  const { t } = useTranslation();
  const { formatDateTime, formatDate, formatAge, enumLabel } = useFormatters();
  const user = useAuthStore((state) => state.user);
  const administrator = isAdministrator(user);
  // An « off-farm » ancestor is known for the lineage only: no collar, map or sensors.
  const offFarm = animal.origin === "ANCESTOR";
  const deviceId = animal.esp32_device?.id;

  const farmQuery = useQuery({
    queryKey: ["farm", animal.farm_id],
    queryFn: () => getFarm(animal.farm_id),
    enabled: Boolean(animal.farm_id),
  });
  const currentLocationQuery = useQuery({
    queryKey: ["animal-location", animal.id],
    queryFn: () => getCurrentAnimalLocation(animal.id),
    enabled: !offFarm,
  });
  const historyQuery = useQuery({
    queryKey: ["animal-location-history", animal.id],
    queryFn: () => getAnimalLocationHistory(animal.id),
    enabled: !offFarm,
  });
  const routesQuery = useQuery({
    queryKey: ["animal-route-history", animal.id],
    queryFn: () => getAnimalRouteHistory(animal.id),
    enabled: !offFarm,
  });
  const measurementsQuery = useQuery({
    queryKey: ["animal-measurements", animal.id],
    queryFn: () => getAnimalMeasurements(animal.id),
    enabled: !offFarm,
  });
  const receptionsQuery = useQuery({
    queryKey: ["device-receptions", deviceId],
    queryFn: () => getDeviceReceptions(deviceId ?? ""),
    enabled: Boolean(administrator && deviceId && !offFarm),
  });

  const birth = animal.birth_date
    ? `${formatDate(animal.birth_date)} · ${formatAge(animal.birth_date)}`
    : t("common.birthDateUnknown");

  return (
    <Stack spacing={3}>
      {offFarm ? (
        <Stat label={t("animals.birthDate")} value={birth} />
      ) : (
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6} md={3}>
            <Stat label={t("animals.birthDate")} value={birth} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Stat
              label={t("animalDetail.esp32")}
              value={animal.esp32_device?.device_identifier ?? t("common.notAssigned")}
            />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Stat
              label={t("animalDetail.battery")}
              value={
                animal.esp32_device?.battery_level == null
                  ? t("animalDetail.noTelemetry")
                  : t("common.percent", { value: animal.esp32_device.battery_level })
              }
            />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Stat
              label={t("animalDetail.lastContact")}
              value={
                animal.esp32_device?.last_seen_at
                  ? formatDateTime(animal.esp32_device.last_seen_at)
                  : t("common.never")
              }
            />
          </Grid>
        </Grid>
      )}

      <FamilyTree animalId={animal.id} />

      {offFarm ? null : (
        <>
          <AnimalHerdStatus
            animal={animal}
            canRecordMovements={Boolean(farmQuery.data?.capabilities.can_manage_animals)}
            canDelete={Boolean(farmQuery.data?.capabilities.can_edit_details)}
          />
          <Paper elevation={0} sx={{ overflow: "hidden", border: 1, borderColor: "divider" }}>
            <AnimalTrackingMap
              currentLocation={currentLocationQuery.data ?? null}
              history={historyQuery.data ?? []}
            />
          </Paper>
          {currentLocationQuery.data ? (
            <Typography color="text.secondary">
              {t("animalDetail.latestPosition", {
                lat: currentLocationQuery.data.latitude.toFixed(6),
                lon: currentLocationQuery.data.longitude.toFixed(6),
                date: formatDateTime(currentLocationQuery.data.measured_at),
              })}
            </Typography>
          ) : (
            <Alert severity="info">{t("animalDetail.noLocation")}</Alert>
          )}

          <Stack direction="row" spacing={1} alignItems="center">
            <SensorsIcon color="primary" />
            <Typography variant="h5">{t("animalDetail.sensorReadings")}</Typography>
          </Stack>
          {measurementsQuery.isError ? (
            <Alert severity="error">{t("animalDetail.sensorError")}</Alert>
          ) : null}
          <Grid container spacing={2}>
            {(measurementsQuery.data ?? []).slice(0, 8).map((measurement) => (
              <Grid item xs={12} sm={6} md={3} key={measurement.id}>
                <Paper elevation={0} sx={{ p: 2, border: 1, borderColor: "divider" }}>
                  <Typography color="text.secondary" variant="body2">
                    {enumLabel("measurementType", measurement.measurement_type)}
                  </Typography>
                  <Typography variant="h6" sx={{ mt: 0.75 }}>
                    {measurement.numeric_value ?? measurement.text_value ?? "—"}{" "}
                    {measurement.unit ?? ""}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatDateTime(measurement.measured_at)}
                  </Typography>
                </Paper>
              </Grid>
            ))}
          </Grid>
          {(measurementsQuery.data ?? []).length === 0 && !measurementsQuery.isPending ? (
            <Typography color="text.secondary">{t("animalDetail.noMeasurements")}</Typography>
          ) : null}

          <Stack direction="row" spacing={1} alignItems="center">
            <RouteIcon color="primary" />
            <Typography variant="h5">{t("animalDetail.routeHistory")}</Typography>
          </Stack>
          {routesQuery.isError ? (
            <Alert severity="error">{t("animalDetail.routeError")}</Alert>
          ) : null}
          {(routesQuery.data ?? []).map((route) => (
            <Paper key={route.id} elevation={0} sx={{ p: 2, border: 1, borderColor: "divider" }}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                justifyContent="space-between"
                spacing={1}
              >
                <div>
                  <Typography fontWeight={700}>
                    {route.is_current
                      ? t("animalDetail.currentRoute")
                      : t("animalDetail.previousRoute")}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t("common.loraGatewayShort", { id: route.lora_gateway_id.slice(0, 8) })}
                  </Typography>
                </div>
                <Typography variant="body2" color="text.secondary">
                  {t("animalDetail.routeStats", {
                    packets: route.message_count,
                    rssi: route.average_rssi ?? "—",
                    snr: route.average_snr ?? "—",
                  })}
                </Typography>
              </Stack>
            </Paper>
          ))}
          {(routesQuery.data ?? []).length === 0 ? (
            <Stack direction="row" spacing={1} alignItems="center">
              <SensorsIcon color="disabled" />
              <Typography color="text.secondary">{t("animalDetail.noRoute")}</Typography>
            </Stack>
          ) : null}

          {administrator ? (
            <>
              <Stack direction="row" spacing={1} alignItems="center">
                <SensorsIcon color="primary" />
                <Typography variant="h5">{t("animalDetail.packetLog")}</Typography>
              </Stack>
              {receptionsQuery.isError ? (
                <Alert severity="error">{t("animalDetail.packetError")}</Alert>
              ) : null}
              {(receptionsQuery.data ?? []).slice(0, 20).map((reception) => (
                <Paper
                  key={reception.id}
                  elevation={0}
                  sx={{ p: 2, border: 1, borderColor: "divider" }}
                >
                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    justifyContent="space-between"
                    spacing={1}
                  >
                    <div>
                      <Typography fontWeight={700}>
                        {reception.message_type} · {reception.message_identifier}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {t("common.loraGatewayShort", {
                          id: reception.lora_gateway_id.slice(0, 8),
                        })}
                      </Typography>
                    </div>
                    <Typography variant="body2" color="text.secondary">
                      {t("animalDetail.packetStats", {
                        rssi: reception.signal_strength ?? "—",
                        snr: reception.signal_to_noise_ratio ?? "—",
                        date: formatDateTime(reception.received_at),
                      })}
                    </Typography>
                  </Stack>
                </Paper>
              ))}
              {(receptionsQuery.data ?? []).length === 0 && !receptionsQuery.isPending ? (
                <Typography color="text.secondary">{t("animalDetail.noPackets")}</Typography>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </Stack>
  );
}
