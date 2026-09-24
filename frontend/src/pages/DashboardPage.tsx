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

import { getDashboardSummary, getFarms } from "../api/operationsApi";
import { getFarmSiteStatus, setFarmSite } from "../api/siteApi";
import { getSyncStatus } from "../api/syncApi";
import { useAuthStore } from "../store/authStore";

export function DashboardPage() {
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
            Operations overview
          </Typography>
          <Typography color="text.secondary">
            A clear view of your farms, animals, and current activity.
          </Typography>
        </Box>
        {dashboard.isPending ? <CircularProgress aria-label="Loading operational data" /> : null}
        {dashboard.isError ? <Alert severity="error">Unable to load operational data.</Alert> : null}
        {dashboard.data ? (
          <Grid container spacing={2}>
            {dashboard.data.metrics.map((metric) => (
              <Grid item xs={12} sm={6} lg={3} key={metric.label}>
                <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
                  <Typography color="text.secondary" variant="body2">
                    {metric.label}
                  </Typography>
                  <Typography variant="h4" sx={{ mt: 1 }}>
                    {metric.value}
                  </Typography>
                  <Typography color="text.secondary" variant="body2" sx={{ mt: 1 }}>
                    {metric.detail}
                  </Typography>
                </Paper>
              </Grid>
            ))}
          </Grid>
        ) : null}
        {administrator && siteStatus.data?.deployment_role === "farm" ? (
          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack spacing={2}>
              <Box>
                <Typography variant="h6">This farm server</Typography>
                <Typography color="text.secondary" variant="body2">
                  Choose the farm where this physical server is installed. Each owner, manager,
                  veterinarian, or employee sees the one farm assigned to their account.
                </Typography>
              </Box>
              {!siteStatus.data.configured ? (
                <Alert severity="warning">
                  Select this server&apos;s physical location for local device and synchronization
                  settings.
                </Alert>
              ) : (
                <Alert severity="success">
                  This server is assigned to {siteStatus.data.farm_name}.
                </Alert>
              )}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems="stretch">
                <FormControl size="small" fullWidth>
                  <InputLabel id="farm-site-label">Farm at this location</InputLabel>
                  <Select
                    labelId="farm-site-label"
                    label="Farm at this location"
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
                  Save farm
                </Button>
              </Stack>
              {saveSite.isError ? (
                <Alert severity="error">This farm could not be assigned to the server.</Alert>
              ) : null}
            </Stack>
          </Paper>
        ) : null}
        {administrator && syncStatus.data ? (
          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={1}>
              <Box>
                <Typography variant="h6">Farm server and cloud</Typography>
                <Typography color="text.secondary" variant="body2">
                  This farm server keeps working locally when the internet is unavailable.
                </Typography>
              </Box>
              <Box>
                <Typography fontWeight={700}>
                  {syncStatus.data.cloud_configured
                    ? `${syncStatus.data.pending_events} updates waiting`
                    : "Local operation ready"}
                </Typography>
                <Typography color="text.secondary" variant="body2">
                  {syncStatus.data.cloud_configured
                    ? syncStatus.data.last_synced_at
                      ? `Last cloud update ${new Date(syncStatus.data.last_synced_at).toLocaleString()}`
                      : "Waiting for the first cloud connection"
                    : "Cloud connection can be configured without affecting local work"}
                </Typography>
              </Box>
            </Stack>
          </Paper>
        ) : null}
      </Stack>
    </Container>
  );
}
