import { useQuery } from "@tanstack/react-query";
import { Box, Paper, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { getSyncStatus } from "../../api/syncApi";
import { useFormatters } from "../../i18n/format";
import { useAuthStore } from "../../store/authStore";

/** « Serveur de ferme et cloud »: updates waiting for the cloud, last sending (administrator only). */
export function CloudSyncPanel() {
  const { t } = useTranslation();
  const { formatDateTime } = useFormatters();
  const user = useAuthStore((state) => state.user);
  const administrator = Boolean(user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"));
  const syncStatus = useQuery({
    queryKey: ["sync", "status"],
    queryFn: getSyncStatus,
    enabled: administrator,
    refetchInterval: 30_000,
  });

  if (!administrator || !syncStatus.data) return null;

  return (
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
      <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={1}>
        <Box>
          <Typography variant="h6" component="h2">{t("dashboard.cloudTitle")}</Typography>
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
  );
}
