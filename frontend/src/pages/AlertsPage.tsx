import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, Container, Paper, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { getAlerts, updateAlert } from "../api/livestockApi";
import { translateAlertMessage, translateAlertTitle } from "../i18n/backendText";
import { useFormatters } from "../i18n/format";
import { isAdministrator, isReadOnly } from "../features/authentication/access";
import { useAuthStore } from "../store/authStore";
import { SearchField } from "../features/search/SearchField";
import { matchesSearch } from "../features/search/searchText";

/** Same rule as the server: every role except read-only acknowledges alerts (vet and worker included). */
function canUpdateAlerts(user: ReturnType<typeof useAuthStore.getState>["user"]) {
  return Boolean(user && user.roles.length > 0 && !isReadOnly(user)) || isAdministrator(user);
}

export function AlertsPage() {
  const { t } = useTranslation();
  const { formatDateTime, enumLabel } = useFormatters();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const canUpdate = canUpdateAlerts(user);
  const alerts = useQuery({ queryKey: ["alerts"], queryFn: getAlerts });
  const [query, setQuery] = useState("");
  const shown = (alerts.data ?? []).filter((alertItem) =>
    matchesSearch(query, [
      alertItem.title,
      alertItem.message,
      enumLabel("alertSeverity", alertItem.severity),
      enumLabel("alertType", alertItem.alert_type),
      enumLabel("alertStatus", alertItem.status),
    ]),
  );
  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "READ" | "RESOLVED" }) => updateAlert(id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["alerts"] }),
  });

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box><Stack direction="row" spacing={1} alignItems="center"><WarningAmberIcon color="primary" /><Typography variant="h4">{t("alerts.title")}</Typography></Stack><Typography color="text.secondary" sx={{ mt: 1 }}>{t("alerts.subtitle")}</Typography></Box>
        {alerts.isError ? <Alert severity="error">{t("alerts.loadError")}</Alert> : null}
        {alerts.data?.length ? <SearchField value={query} onChange={setQuery} placeholder={t("alerts.searchPlaceholder")} /> : null}
        {query && alerts.data?.length && shown.length === 0 ? <Typography color="text.secondary">{t("search.noResult", { query })}</Typography> : null}
        {shown.map((alertItem) => (
          <Paper key={alertItem.id} elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={2}>
              <Box><Stack direction="row" spacing={1} alignItems="center"><Typography variant="h6">{translateAlertTitle(t, alertItem.title)}</Typography><Chip size="small" label={enumLabel("alertSeverity", alertItem.severity)} color={alertItem.severity === "CRITICAL" ? "error" : "warning"} /></Stack><Typography color="text.secondary" sx={{ mt: 1 }}>{translateAlertMessage(t, alertItem.message)}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{formatDateTime(alertItem.occurred_at)} · {enumLabel("alertType", alertItem.alert_type)}</Typography></Box>
              {canUpdate && !["RESOLVED", "DISMISSED"].includes(alertItem.status) ? <Stack direction="row" spacing={1} alignItems="start"><Button size="small" variant="outlined" onClick={() => updateMutation.mutate({ id: alertItem.id, status: "READ" })}>{t("alerts.markRead")}</Button><Button size="small" variant="contained" onClick={() => updateMutation.mutate({ id: alertItem.id, status: "RESOLVED" })}>{t("alerts.resolve")}</Button></Stack> : <Chip label={enumLabel("alertStatus", alertItem.status)} size="small" variant="outlined" />}
            </Stack>
          </Paper>
        ))}
        {alerts.data?.length === 0 ? <Alert severity="success">{t("alerts.empty")}</Alert> : null}
      </Stack>
    </Container>
  );
}
