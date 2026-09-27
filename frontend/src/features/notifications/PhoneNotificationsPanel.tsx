import PhoneAndroidOutlinedIcon from "@mui/icons-material/PhoneAndroidOutlined";
import { Alert, Box, Button, Paper, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  disablePhoneNotifications,
  enablePhoneNotifications,
  hasPushSubscription,
  phoneNotificationsOn,
  phoneSupport,
} from "./phoneNotifications";

type State = "unsupported" | "denied" | "off" | "on";

function currentState(): State {
  const support = phoneSupport();
  if (!support.notifications) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return phoneNotificationsOn() ? "on" : "off";
}

/** « Notifications sur ce téléphone »: each person turns them on for their own device. */
export function PhoneNotificationsPanel() {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<State>(currentState);
  const [push, setPush] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void hasPushSubscription().then(setPush);
  }, [state]);

  const turnOn = async () => {
    setBusy(true);
    try {
      const result = await enablePhoneNotifications(i18n.language);
      setPush(result.push);
    } finally {
      setState(currentState());
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setBusy(true);
    try {
      await disablePhoneNotifications();
    } finally {
      setState(currentState());
      setBusy(false);
    }
  };

  return (
    <Paper elevation={0} sx={{ p: { xs: 2, sm: 3 }, border: 1, borderColor: "divider" }}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={1} alignItems="center">
          <PhoneAndroidOutlinedIcon color="primary" />
          <Typography variant="h6" component="h2">{t("phone.title")}</Typography>
        </Stack>
        {state === "unsupported" ? <Alert severity="info">{t("phone.unsupported")}</Alert> : null}
        {state === "denied" ? <Alert severity="warning">{t("phone.denied")}</Alert> : null}
        {state === "off" ? <Typography color="text.secondary">{t("phone.offHelp")}</Typography> : null}
        {state === "on" ? (
          <Alert severity="success">{push ? t("phone.onPush") : t("phone.onLocal")}</Alert>
        ) : null}
        <Box>
          {state === "off" ? (
            <Button variant="contained" onClick={() => void turnOn()} disabled={busy} sx={{ minHeight: 44 }}>
              {t("phone.enable")}
            </Button>
          ) : null}
          {state === "on" ? (
            <Button variant="outlined" onClick={() => void turnOff()} disabled={busy} sx={{ minHeight: 44 }}>
              {t("phone.disable")}
            </Button>
          ) : null}
        </Box>
        <Typography variant="body2" color="text.secondary">{t("phone.install")}</Typography>
      </Stack>
    </Paper>
  );
}
