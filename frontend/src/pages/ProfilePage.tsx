import AccountCircleOutlinedIcon from "@mui/icons-material/AccountCircleOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { Alert, Box, Button, Chip, Container, Paper, Stack, TextField, Typography } from "@mui/material";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { changeOwnPassword, updateProfile } from "../api/profileApi";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";
import { PhoneNotificationsPanel } from "../features/notifications/PhoneNotificationsPanel";

const MIN_PASSWORD = 8;

export function ProfilePage() {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const user = useAuthStore((state) => state.user);
  const accessToken = useAuthStore((state) => state.accessToken);
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const setSession = useAuthStore((state) => state.setSession);

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");

  const profile = useMutation({
    mutationFn: () => updateProfile({ full_name: fullName.trim(), phone: phone.trim() }),
    onSuccess: (updated) => {
      if (accessToken && refreshToken) {
        setSession({ access_token: accessToken, refresh_token: refreshToken, token_type: "bearer" }, updated);
      }
    },
  });
  const password = useMutation({
    mutationFn: () => changeOwnPassword(currentPassword, newPassword),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
    },
  });

  if (!user) return null;
  const passwordMismatch = confirmation.length > 0 && confirmation !== newPassword;
  const passwordError = axios.isAxiosError(password.error) && password.error.response?.status === 403
    ? t("profile.wrongPassword")
    : t("profile.passwordError");

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <AccountCircleOutlinedIcon color="primary" />
            <Typography variant="h4">{t("profile.title")}</Typography>
          </Stack>
          <Typography color="text.secondary" sx={{ mt: 1 }}>{t("profile.subtitle")}</Typography>
        </Box>

        <Paper
          component="form"
          elevation={0}
          sx={{ p: { xs: 2, sm: 3 }, border: 1, borderColor: "divider" }}
          onSubmit={(event) => {
            event.preventDefault();
            profile.mutate();
          }}
        >
          <Stack spacing={2}>
            <Typography variant="h6">{t("profile.details")}</Typography>
            <TextField label={t("profile.email")} value={user.email} disabled helperText={t("profile.emailHelp")} />
            <TextField label={t("profile.fullName")} value={fullName} onChange={(event) => setFullName(event.target.value)} required inputProps={{ minLength: 2, maxLength: 160 }} />
            <TextField
              label={t("profile.phone")}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              helperText={t("profile.phoneHelp")}
              inputProps={{ inputMode: "tel", maxLength: 40, dir: "ltr" }}
            />
            {user.roles.length > 0 ? (
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" aria-label={t("profile.roles")}>
                {user.roles.map((role) => <Chip key={role.id} label={enumLabel("role", role.name)} />)}
              </Stack>
            ) : null}
            {profile.isSuccess ? <Alert severity="success">{t("profile.saved")}</Alert> : null}
            {profile.isError ? <Alert severity="error">{t("profile.saveError")}</Alert> : null}
            <Box>
              <Button type="submit" variant="contained" disabled={fullName.trim().length < 2 || profile.isPending} sx={{ minHeight: 44 }}>
                {t("profile.save")}
              </Button>
            </Box>
          </Stack>
        </Paper>

        <Paper
          component="form"
          elevation={0}
          sx={{ p: { xs: 2, sm: 3 }, border: 1, borderColor: "divider" }}
          onSubmit={(event) => {
            event.preventDefault();
            password.mutate();
          }}
        >
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <LockOutlinedIcon color="primary" />
              <Typography variant="h6">{t("profile.passwordTitle")}</Typography>
            </Stack>
            <TextField label={t("profile.currentPassword")} type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
            <TextField
              label={t("profile.newPassword")}
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              helperText={t("profile.passwordRule", { count: MIN_PASSWORD })}
              required
            />
            <TextField
              label={t("profile.confirmPassword")}
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              error={passwordMismatch}
              helperText={passwordMismatch ? t("profile.passwordMismatch") : " "}
              required
            />
            {password.isSuccess ? <Alert severity="success">{t("profile.passwordChanged")}</Alert> : null}
            {password.isError ? <Alert severity="error">{passwordError}</Alert> : null}
            <Box>
              <Button
                type="submit"
                variant="contained"
                disabled={!currentPassword || newPassword.length < MIN_PASSWORD || newPassword !== confirmation || password.isPending}
                sx={{ minHeight: 44 }}
              >
                {t("profile.changePassword")}
              </Button>
            </Box>
          </Stack>
        </Paper>

        <PhoneNotificationsPanel />
      </Stack>
    </Container>
  );
}
