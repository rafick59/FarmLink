import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";

import { getDashboardSummary, getFarms } from "../api/operationsApi";
import { HerdCollarPanel } from "../features/dashboard/HerdCollarPanel";
import { getFarmSiteStatus, setFarmSite } from "../api/siteApi";
import { getSyncStatus } from "../api/syncApi";
import { translateMetricDetail, translateMetricLabel } from "../i18n/backendText";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";

export function DashboardPage() {
  const { t } = useTranslation();
  const { formatDateTime } = useFormatters();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const [selectedFarmId, setSelectedFarmId] = useState("");
  const administrator = Boolean(
    user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"),
  );
  const dashboard = useQuery({ queryKey: ["operations", "dashboard"], queryFn: getDashboardSummary });
  const syncStatus = useQuery({
    queryKey: ["sync", "status"],
    queryFn: getSyncStatus,
    enabled: administrator,
    refetchInterval: 30_000,
  });
  const siteStatus = useQuery({
    queryKey: ["site"],
    queryFn: getFarmSiteStatus,
    enabled: administrator,
  });
  const farms = useQuery({
    queryKey: ["operations", "farms"],
    queryFn: getFarms,
    enabled: administrator && siteStatus.data?.deployment_role === "farm",
  });
  const saveSite = useMutation({
    mutationFn: setFarmSite,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["site"] }),
        queryClient.invalidateQueries({ queryKey: ["operations"] }),
        queryClient.invalidateQueries({ queryKey: ["farms"] }),
        queryClient.invalidateQueries({ queryKey: ["animals"] }),
      ]);
    },
  });

  useEffect(() => {
    if (siteStatus.data?.farm_id) {
      setSelectedFarmId(siteStatus.data.farm_id);
    }
  }, [siteStatus.data?.farm_id]);

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box>
          <Typography variant="h4" component="h1">
            {t("dashboard.title")}
          </Typography>
          <Typography color="text.secondary">
            {t("dashboard.subtitle")}
          </Typography>
        </Box>
        {dashboard.isPending ? <CircularProgress aria-label={t("dashboard.loading")} /> : null}
        {dashboard.isError ? <Alert severity="error">{t("dashboard.loadError")}</Alert> : null}
        {dashboard.data ? (
          <Grid container spacing={2}>
            {dashboard.data.metrics.map((metric) => (
              <Grid item xs={12} sm={6} lg={3} key={metric.label}>
                <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                  <Typography color="text.secondary" variant="body2">
                    {translateMetricLabel(t, metric.label)}
                  </Typography>
                  <Typography variant="h4" sx={{ mt: 1 }}>
                    {metric.value}
                  </Typography>
                  <Typography color="text.secondary" variant="body2" sx={{ mt: 1 }}>
                    {translateMetricDetail(t, metric.detail)}
                  </Typography>
                </Paper>
              </Grid>
            ))}
          </Grid>
        ) : null}
        <HerdCollarPanel />
        {administrator && siteStatus.data?.deployment_role === "farm" ? (
          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack spacing={2}>
              <Box>
                <Typography variant="h6">{t("dashboard.siteTitle")}</Typography>
                <Typography color="text.secondary" variant="body2">
                  {t("dashboard.siteDescription")}
                </Typography>
              </Box>
              {!siteStatus.data.configured ? (
                <Alert severity="warning">
                  {t("dashboard.siteNotConfigured")}
                </Alert>
              ) : (
                <Alert severity="success">
                  {t("dashboard.siteAssigned", { farm: siteStatus.data.farm_name })}
                </Alert>
              )}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems="stretch">
                <FormControl size="small" fullWidth>
                  <InputLabel id="farm-site-label">{t("dashboard.farmAtLocation")}</InputLabel>
                  <Select
                    labelId="farm-site-label"
                    label={t("dashboard.farmAtLocation")}
                    value={selectedFarmId}
                    onChange={(event) => setSelectedFarmId(event.target.value)}
                  >
                    {farms.data?.map((farm) => (
                      <MenuItem key={farm.id} value={farm.id}>
                        {farm.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Button
                  variant="contained"
                  disabled={!selectedFarmId || saveSite.isPending}
                  onClick={() => saveSite.mutate(selectedFarmId)}
                  sx={{ minWidth: 150 }}
                >
                  {t("dashboard.saveFarm")}
                </Button>
              </Stack>
              {saveSite.isError ? (
                <Alert severity="error">{t("dashboard.siteSaveError")}</Alert>
              ) : null}
            </Stack>
          </Paper>
        ) : null}
        {administrator && syncStatus.data ? (
          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={1}>
              <Box>
                <Typography variant="h6">{t("dashboard.cloudTitle")}</Typography>
                <Typography color="text.secondary" variant="body2">
                  {t("dashboard.cloudDescription")}
                </Typography>
              </Box>
              <Box>
                <Typography fontWeight={700}>
                  {syncStatus.data.cloud_configured
                    ? t("dashboard.updatesWaiting", { value: syncStatus.data.pending_events })
                    : t("dashboard.localReady")}
                </Typography>
                <Typography color="text.secondary" variant="body2">
                  {syncStatus.data.cloud_configured
                    ? syncStatus.data.last_synced_at
                      ? t("dashboard.lastCloudUpdate", { date: formatDateTime(syncStatus.data.last_synced_at) })
                      : t("dashboard.waitingFirstCloud")
                    : t("dashboard.cloudOptional")}
                </Typography>
              </Box>
            </Stack>
          </Paper>
        ) : null}
      </Stack>
    </Container>
  );
}
