import NotificationsActiveOutlinedIcon from "@mui/icons-material/NotificationsActiveOutlined";
import NotificationsOffOutlinedIcon from "@mui/icons-material/NotificationsOffOutlined";
import { Alert, Box, CircularProgress, FormControlLabel, Paper, Stack, Switch, Typography } from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { getNotificationSettings, setFarmNotifications, setMemberNotifications } from "../../api/notificationsApi";
import { useFormatters } from "../../i18n/format";

/**
 * Only the owner (and the system administrator) turns the farm's notifications off,
 * for everyone or for one person; they stay off until turned back on.
 */
export function NotificationSettingsPanel({ farmId }: { farmId: string }) {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ["notification-settings", farmId], queryFn: () => getNotificationSettings(farmId) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notification-settings", farmId] });
  const farmSwitch = useMutation({ mutationFn: (enabled: boolean) => setFarmNotifications(farmId, enabled), onSuccess: refresh });
  const memberSwitch = useMutation({
    mutationFn: ({ userId, enabled }: { userId: string; enabled: boolean }) => setMemberNotifications(farmId, userId, enabled),
    onSuccess: refresh,
  });
  const enabled = settings.data?.enabled ?? true;

  return (
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
      <Stack spacing={1.5}>
        {settings.isPending ? <CircularProgress size={24} /> : null}
        {settings.isError ? <Alert severity="error">{t("notifications.settings.loadError")}</Alert> : null}
        {farmSwitch.isError || memberSwitch.isError ? <Alert severity="error">{t("notifications.settings.saveError")}</Alert> : null}
        {settings.data ? (
          <>
            <FormControlLabel
              control={<Switch checked={enabled} onChange={(event) => farmSwitch.mutate(event.target.checked)} disabled={farmSwitch.isPending} />}
              label={
                <Stack direction="row" spacing={1} alignItems="center">
                  {enabled ? <NotificationsActiveOutlinedIcon color="primary" /> : <NotificationsOffOutlinedIcon color="warning" />}
                  <Typography fontWeight={700}>{enabled ? t("notifications.settings.farmOn") : t("notifications.settings.farmOff")}</Typography>
                </Stack>
              }
              sx={{ minHeight: 44 }}
            />
            <Typography variant="body2" color="text.secondary">{t("notifications.settings.help")}</Typography>
            {settings.data.members.map((member) => (
              <Stack
                key={member.user_id}
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                spacing={1}
                sx={{ py: 1, borderTop: 1, borderColor: "divider" }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography fontWeight={700}>{member.name}</Typography>
                  <Typography variant="body2" color="text.secondary">{enumLabel("role", member.role)}</Typography>
                </Box>
                <Switch
                  checked={member.enabled}
                  disabled={!enabled || memberSwitch.isPending}
                  onChange={(event) => memberSwitch.mutate({ userId: member.user_id, enabled: event.target.checked })}
                  inputProps={{ "aria-label": t("notifications.settings.memberSwitch", { name: member.name }) }}
                />
              </Stack>
            ))}
          </>
        ) : null}
      </Stack>
    </Paper>
  );
}
