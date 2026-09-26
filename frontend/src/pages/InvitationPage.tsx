import GroupAddIcon from "@mui/icons-material/GroupAdd";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";

import { acceptInvitation, previewInvitation } from "../api/invitationsApi";
import { axiosClient } from "../api/axiosClient";
import { ColorModeSwitcher } from "../components/ColorModeSwitcher";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { FarmPulseLogo } from "../components/brand/FarmPulseLogo";
import { homePath } from "../features/authentication/access";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";
import type { TokenPair, User } from "../types/auth";

const MIN_PASSWORD = 8;

/** Public page of an invitation link: join the farm, creating the account if needed. */
export function InvitationPage() {
  const { t } = useTranslation();
  const { enumLabel, formatDateTime } = useFormatters();
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated());
  const accessToken = useAuthStore((state) => state.accessToken);
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const setSession = useAuthStore((state) => state.setSession);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");

  const preview = useQuery({ queryKey: ["invitation", code], queryFn: () => previewInvitation(code), retry: false });

  const join = useMutation({
    mutationFn: async () => {
      const accepted = await acceptInvitation(
        code,
        isAuthenticated ? undefined : { full_name: fullName.trim(), email: email.trim(), password, phone: phone.trim() || undefined },
      );
      const session: TokenPair = accepted.tokens ?? {
        access_token: accessToken ?? "",
        refresh_token: refreshToken ?? "",
        token_type: "bearer",
      };
      // The account now has a role on this farm: reload it with its new roles.
      const { data: user } = await axiosClient.get<User>("/me", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      return { session, user };
    },
    onSuccess: ({ session, user }) => {
      setSession(session, user);
      navigate(homePath(user), { replace: true });
    },
  });

  const joinError = (() => {
    if (!axios.isAxiosError(join.error)) return t("invitation.joinError");
    if (join.error.response?.status === 409) {
      return isAuthenticated ? t("invitation.alreadyMember") : t("invitation.emailExists");
    }
    if (join.error.response?.status === 404) return t("invitation.invalid");
    return t("invitation.joinError");
  })();
  const passwordMismatch = confirmation.length > 0 && confirmation !== password;
  const formValid =
    fullName.trim().length >= 2 && email.includes("@") && password.length >= MIN_PASSWORD && password === confirmation;

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default", py: { xs: 3, sm: 6 } }}>
      <Container maxWidth="sm">
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
          <FarmPulseLogo size={40} />
          <Stack direction="row" spacing={1} alignItems="center">
            <LanguageSwitcher />
            <ColorModeSwitcher />
          </Stack>
        </Stack>
        <Paper elevation={0} sx={{ p: { xs: 2.5, sm: 4 }, border: 1, borderColor: "divider" }}>
          {preview.isPending ? (
            <Stack alignItems="center" sx={{ py: 4 }}><CircularProgress aria-label={t("invitation.loading")} /></Stack>
          ) : preview.isError ? (
            <Stack spacing={2}>
              <Typography variant="h5" component="h1">{t("invitation.title")}</Typography>
              <Alert severity="warning">{t("invitation.invalid")}</Alert>
              <Button component={RouterLink} to="/login" variant="outlined" sx={{ minHeight: 44, alignSelf: "flex-start" }}>{t("invitation.goToLogin")}</Button>
            </Stack>
          ) : (
            <Stack
              component="form"
              spacing={2}
              onSubmit={(event) => {
                event.preventDefault();
                join.mutate();
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <GroupAddIcon color="primary" />
                <Typography variant="h5" component="h1">{t("invitation.title")}</Typography>
              </Stack>
              <Typography>
                {t("invitation.summary", { farm: preview.data.farm_name, role: enumLabel("role", preview.data.role_name) })}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t("invitation.expires", { date: formatDateTime(preview.data.expires_at) })}
              </Typography>

              {isAuthenticated ? null : (
                <>
                  <Typography fontWeight={700}>{t("invitation.createAccount")}</Typography>
                  <TextField label={t("common.fullName")} value={fullName} onChange={(event) => setFullName(event.target.value)} required autoComplete="name" />
                  <TextField label={t("common.email")} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
                  <TextField label={t("profile.phone")} value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" inputProps={{ inputMode: "tel", dir: "ltr" }} />
                  <TextField label={t("auth.password")} type="password" value={password} onChange={(event) => setPassword(event.target.value)} helperText={t("profile.passwordRule", { count: MIN_PASSWORD })} required autoComplete="new-password" />
                  <TextField
                    label={t("profile.confirmPassword")}
                    type="password"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    error={passwordMismatch}
                    helperText={passwordMismatch ? t("profile.passwordMismatch") : " "}
                    required
                    autoComplete="new-password"
                  />
                </>
              )}
              {join.isError ? <Alert severity="error">{joinError}</Alert> : null}
              <Button type="submit" variant="contained" size="large" disabled={join.isPending || (!isAuthenticated && !formValid)} sx={{ minHeight: 52 }}>
                {join.isPending ? t("invitation.joining") : t("invitation.join", { farm: preview.data.farm_name })}
              </Button>
              {isAuthenticated ? null : (
                <Button component={RouterLink} to={`/login?next=${encodeURIComponent(`/invitation/${code}`)}`} sx={{ minHeight: 44 }}>
                  {t("invitation.haveAccount")}
                </Button>
              )}
            </Stack>
          )}
        </Paper>
      </Container>
    </Box>
  );
}
