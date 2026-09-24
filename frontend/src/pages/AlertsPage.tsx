import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, Container, Paper, Stack, Typography } from "@mui/material";

import { getAlerts, updateAlert } from "../api/livestockApi";
import { useAuthStore } from "../store/authStore";

function canUpdateAlerts(user: ReturnType<typeof useAuthStore.getState>["user"]) {
  return Boolean(user?.is_superuser || user?.roles.some((role) => ["SYSTEM_ADMIN", "FARM_OWNER", "FARM_MANAGER"].includes(role.name)));
}

export function AlertsPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const canUpdate = canUpdateAlerts(user);
  const alerts = useQuery({ queryKey: ["alerts"], queryFn: getAlerts });
  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "READ" | "RESOLVED" }) => updateAlert(id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["alerts"] }),
  });

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box><Stack direction="row" spacing={1} alignItems="center"><WarningAmberIcon color="primary" /><Typography variant="h4">Alerts</Typography></Stack><Typography color="text.secondary" sx={{ mt: 1 }}>Farm-scoped operational alerts from animal, location, device and network events.</Typography></Box>
        {alerts.isError ? <Alert severity="error">Unable to load alerts.</Alert> : null}
        {(alerts.data ?? []).map((alertItem) => (
          <Paper key={alertItem.id} elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={2}>
              <Box><Stack direction="row" spacing={1} alignItems="center"><Typography variant="h6">{alertItem.title}</Typography><Chip size="small" label={alertItem.severity} color={alertItem.severity === "CRITICAL" ? "error" : "warning"} /></Stack><Typography color="text.secondary" sx={{ mt: 1 }}>{alertItem.message}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{new Date(alertItem.occurred_at).toLocaleString()} · {alertItem.alert_type.replace(/_/g, " ")}</Typography></Box>
              {canUpdate && !["RESOLVED", "DISMISSED"].includes(alertItem.status) ? <Stack direction="row" spacing={1} alignItems="start"><Button size="small" variant="outlined" onClick={() => updateMutation.mutate({ id: alertItem.id, status: "READ" })}>Mark read</Button><Button size="small" variant="contained" onClick={() => updateMutation.mutate({ id: alertItem.id, status: "RESOLVED" })}>Resolve</Button></Stack> : <Chip label={alertItem.status} size="small" variant="outlined" />}
            </Stack>
          </Paper>
        ))}
        {alerts.data?.length === 0 ? <Alert severity="success">No current alerts for your assigned farms.</Alert> : null}
      </Stack>
    </Container>
  );
}
