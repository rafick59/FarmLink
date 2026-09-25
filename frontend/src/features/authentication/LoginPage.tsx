import LoginIcon from "@mui/icons-material/Login";
import SensorsIcon from "@mui/icons-material/Sensors";
import AgricultureIcon from "@mui/icons-material/Agriculture";
import {
  Alert,
  Box,
  Button,
  Container,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { z } from "zod";

import { login } from "../../api/authApi";
import loginBackdrop from "../../assets/farmpulse-login-pasture.png";
import { ColorModeSwitcher } from "../../components/ColorModeSwitcher";
import { LanguageSwitcher } from "../../components/LanguageSwitcher";
import { useAuthStore } from "../../store/authStore";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setSession = useAuthStore((state) => state.setSession);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated());

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (result) => {
      setSession(result.tokens, result.user);
      navigate("/dashboard", { replace: true });
    },
  });

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <Box
      sx={{
        minHeight: "100vh",
        backgroundImage: (theme) => `linear-gradient(${theme.direction === "rtl" ? "270deg" : "90deg"}, ${alpha(theme.palette.farm.sidebar, 0.95)} 0%, ${alpha(theme.palette.farm.sidebar, 0.74)} 48%, ${alpha(theme.palette.farm.sidebar, 0.16)} 100%), url(${loginBackdrop})`,
        backgroundPosition: "center",
        backgroundSize: "cover",
        display: "flex",
        alignItems: "center",
        py: 4,
      }}
    >
      <Container maxWidth="sm">
        <Stack spacing={3} sx={{ width: "100%", maxWidth: 460, mx: "auto", color: "common.white" }}>
          <Stack direction="row" justifyContent="flex-end" alignItems="center" spacing={1}>
            <LanguageSwitcher onDark />
            <ColorModeSwitcher onDark />
          </Stack>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: 2,
                bgcolor: (theme) => alpha(theme.palette.common.white, 0.16),
                color: "common.white",
                border: 1,
                borderColor: (theme) => alpha(theme.palette.common.white, 0.36),
                display: "grid",
                placeItems: "center",
              }}
            >
              <SensorsIcon aria-hidden />
            </Box>
            <Box>
              <Typography variant="h4" component="h1" sx={{ lineHeight: 1 }}>
                FarmPulse
              </Typography>
              <Typography sx={{ color: (theme) => alpha(theme.palette.common.white, 0.78), mt: 0.5 }}>{t("auth.tagline")}</Typography>
            </Box>
          </Stack>

          <Box><Stack direction="row" spacing={1} alignItems="center"><AgricultureIcon fontSize="small" /><Typography variant="body2" sx={{ fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>{t("auth.platform")}</Typography></Stack></Box>
          <Paper elevation={0} sx={{ p: { xs: 3, sm: 4 }, border: 1, borderColor: (theme) => alpha(theme.palette.common.white, 0.45), bgcolor: (theme) => alpha(theme.palette.background.paper, 0.95), boxShadow: 12 }}>
            <Stack
              component="form"
              spacing={2.5}
              onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
            >
              <Typography variant="h5" component="h2">
                {t("auth.signIn")}
              </Typography>

              {mutation.isError ? (
                <Alert severity="error">{t("auth.invalidCredentials")}</Alert>
              ) : null}

              <Controller
                name="email"
                control={form.control}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    label={t("common.email")}
                    type="email"
                    autoComplete="email"
                    error={Boolean(fieldState.error)}
                    helperText={fieldState.error ? t("auth.invalidEmail") : undefined}
                    fullWidth
                  />
                )}
              />

              <Controller
                name="password"
                control={form.control}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    label={t("auth.password")}
                    type="password"
                    autoComplete="current-password"
                    error={Boolean(fieldState.error)}
                    helperText={fieldState.error ? t("auth.passwordTooShort") : undefined}
                    fullWidth
                  />
                )}
              />

              <Button
                type="submit"
                variant="contained"
                size="large"
                startIcon={<LoginIcon />}
                disabled={mutation.isPending}
              >
                {mutation.isPending ? t("auth.signingIn") : t("auth.submit")}
              </Button>
            </Stack>
          </Paper>
        </Stack>
      </Container>
    </Box>
  );
}
