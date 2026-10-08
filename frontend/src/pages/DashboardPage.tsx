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
import { translateMetricDetail, translateMetricLabel } from "../i18n/backendText";

export function DashboardPage() {
  const { t } = useTranslation();
  const dashboard = useQuery({ queryKey: ["operations", "dashboard"], queryFn: getDashboardSummary });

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
        {/* The farm server and its cloud link live in the Infrastructure page. */}
      </Stack>
    </Container>
  );
}
