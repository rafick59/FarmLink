import AccountCircleOutlinedIcon from "@mui/icons-material/AccountCircleOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { Alert, Box, Button, Chip, Container, Paper, Stack, TextField, Typography } from "@mui/material";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { AVATAR_MAX_MB, changeOwnPassword, deleteAvatar, updateProfile, uploadAvatar } from "../api/profileApi";
import { AvatarCropDialog } from "../components/AvatarCropDialog";
import { UserAvatar } from "../components/UserAvatar";
import type { User } from "../types/auth";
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

  // The new account details replace the signed-in ones (header, menus) at once.
  const keepUser = (updated: User) => {
    if (accessToken && refreshToken) {
      setSession({ access_token: accessToken, refresh_token: refreshToken, token_type: "bearer" }, updated);
    }
  };
  const profile = useMutation({
    mutationFn: () => updateProfile({ full_name: fullName.trim(), phone: phone.trim() }),
    onSuccess: keepUser,
  });
  const photoInput = useRef<HTMLInputElement>(null);
  const [photoTooLarge, setPhotoTooLarge] = useState(false);
  // The chosen photo, being cropped square before it is sent.
  const [cropFile, setCropFile] = useState<File | null>(null);
  const photo = useMutation({
    mutationFn: (square: Blob | null) => (square ? uploadAvatar(square) : deleteAvatar()),
    onSuccess: keepUser,
    onSettled: () => setCropFile(null),
  });
  const choosePhoto = (file: File | undefined) => {
    if (photoInput.current) photoInput.current.value = ""; // the same file can be chosen again
    if (!file) return;
    photo.reset();
    const tooLarge = file.size > AVATAR_MAX_MB * 1024 * 1024;
    setPhotoTooLarge(tooLarge);
    if (!tooLarge) setCropFile(file);
  };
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
  const photoError = axios.isAxiosError(photo.error) && photo.error.response?.status === 415
    ? t("profile.photoInvalid")
    : axios.isAxiosError(photo.error) && photo.error.response?.status === 413
      ? t("profile.photoTooLarge", { count: AVATAR_MAX_MB })
      : t("profile.photoError");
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

        <Paper elevation={0} sx={{ p: { xs: 2, sm: 3 }, border: 1, borderColor: "divider" }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 2, sm: 3 }} alignItems={{ xs: "center", sm: "center" }}>
            <UserAvatar user={user} size={112} sx={{ bgcolor: "primary.dark", opacity: photo.isPending ? 0.5 : 1 }} />
            <Stack spacing={1.5} sx={{ flexGrow: 1, minWidth: 0, width: { xs: "100%", sm: "auto" } }}>
              <Typography variant="h6">{t("profile.photo")}</Typography>
              <Typography variant="body2" color="text.secondary">{t("profile.photoHelp", { count: AVATAR_MAX_MB })}</Typography>
              <input
                ref={photoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(event) => choosePhoto(event.target.files?.[0])}
              />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <Button
                  variant="contained"
                  startIcon={<PhotoCameraOutlinedIcon />}
                  disabled={photo.isPending}
                  onClick={() => photoInput.current?.click()}
                  sx={{ minHeight: 44 }}
                >
                  {user.avatar_url ? t("profile.changePhoto") : t("profile.addPhoto")}
                </Button>
                {user.avatar_url ? (
                  <Button
                    variant="outlined"
                    color="error"
                    startIcon={<DeleteOutlineIcon />}
                    disabled={photo.isPending}
                    onClick={() => { setPhotoTooLarge(false); photo.mutate(null); }}
                    sx={{ minHeight: 44 }}
                  >
                    {t("profile.removePhoto")}
                  </Button>
                ) : null}
              </Stack>
              {photo.isSuccess ? (
                <Alert severity="success">{photo.variables ? t("profile.photoSaved") : t("profile.photoRemoved")}</Alert>
              ) : null}
              {photoTooLarge ? <Alert severity="error">{t("profile.photoTooLarge", { count: AVATAR_MAX_MB })}</Alert> : null}
              {photo.isError ? <Alert severity="error">{photoError}</Alert> : null}
            </Stack>
          </Stack>
          <AvatarCropDialog
            file={cropFile}
            pending={photo.isPending}
            onCancel={() => setCropFile(null)}
            onConfirm={(square) => photo.mutate(square)}
          />
        </Paper>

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
