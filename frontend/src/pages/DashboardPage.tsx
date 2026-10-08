import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  CircularProgress,
  Container,
  Grid,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";

import { getDashboardSummary } from "../api/operationsApi";
import { HerdCollarPanel } from "../features/dashboard/HerdCollarPanel";
import { getSyncStatus } from "../api/syncApi";
import { translateMetricDetail, translateMetricLabel } from "../i18n/backendText";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";

export function DashboardPage() {
  const { t } = useTranslation();
  const { formatDateTime } = useFormatters();
  const user = useAuthStore((state) => state.user);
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
        {/* « Ce serveur de ferme » lives in the Infrastructure page (FarmSitePanel). */}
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
