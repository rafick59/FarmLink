import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, FormControl, InputLabel, MenuItem, Paper, Select, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { getFarms } from "../../api/operationsApi";
import { getFarmSiteStatus, setFarmSite } from "../../api/siteApi";
import { useAuthStore } from "../../store/authStore";

/** « Ce serveur de ferme »: which farm this on-site server belongs to (administrator only). */
export function FarmSitePanel() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const administrator = Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"));
  const [selectedFarmId, setSelectedFarmId] = useState("");
  const siteStatus = useQuery({ queryKey: ["site"], queryFn: getFarmSiteStatus, enabled: administrator });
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

  if (!administrator || siteStatus.data?.deployment_role !== "farm") return null;

  return (
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
      <Stack spacing={2}>
        <Box>
          <Typography variant="h6" component="h2">{t("dashboard.siteTitle")}</Typography>
          <Typography color="text.secondary" variant="body2">
            {t("dashboard.siteDescription")}
          </Typography>
        </Box>
        {!siteStatus.data.configured ? (
          <Alert severity="warning">{t("dashboard.siteNotConfigured")}</Alert>
        ) : (
          <Alert severity="success">{t("dashboard.siteAssigned", { farm: siteStatus.data.farm_name })}</Alert>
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
        {saveSite.isError ? <Alert severity="error">{t("dashboard.siteSaveError")}</Alert> : null}
      </Stack>
    </Paper>
  );
}
