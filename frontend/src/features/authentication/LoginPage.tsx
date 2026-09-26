import AccessTimeIcon from "@mui/icons-material/AccessTime";
import EmailOutlinedIcon from "@mui/icons-material/EmailOutlined";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import LoginIcon from "@mui/icons-material/Login";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";
import MonitorHeartOutlinedIcon from "@mui/icons-material/MonitorHeartOutlined";
import PhoneOutlinedIcon from "@mui/icons-material/PhoneOutlined";
import SensorsIcon from "@mui/icons-material/Sensors";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import {
  Alert,
  Box,
  Button,
  Container,
  Link,
  Paper,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { alpha, type Theme } from "@mui/material/styles";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";

import { login } from "../../api/authApi";
import loginBackdrop from "../../assets/farmpulse-login-pasture.png";
import { brandColors } from "../../components/brand/brandColors";
import { FarmPulseLogo } from "../../components/brand/FarmPulseLogo";
import { ColorModeSwitcher } from "../../components/ColorModeSwitcher";
import { LanguageSwitcher } from "../../components/LanguageSwitcher";
import { company, hasCompanyContact, hasCompanyLocation } from "../../config/company";
import { homePath } from "./access";
import { useAuthStore } from "../../store/authStore";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

type LoginFormValues = z.infer<typeof loginSchema>;

/** Only an address inside the application (never another site) after signing in. */
function safeNext(value: string | null): string | null {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : null;
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setSession = useAuthStore((state) => state.setSession);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated());
  const user = useAuthStore((state) => state.user);
  const [searchParams] = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const compact = useMediaQuery((theme: Theme) => theme.breakpoints.down("sm"));

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (result) => {
      setSession(result.tokens, result.user);
      navigate(next ?? homePath(result.user), { replace: true });
    },
  });

  if (isAuthenticated) {
    return <Navigate to={next ?? homePath(user)} replace />;
  }

  const translucent = (opacity: number) => (theme: Theme) => alpha(theme.palette.common.white, opacity);
  const features = [
    { icon: <SensorsIcon />, title: t("auth.featureCollars"), text: t("auth.featureCollarsText") },
    { icon: <VideocamOutlinedIcon />, title: t("auth.featureCameras"), text: t("auth.featureCamerasText") },
    { icon: <MonitorHeartOutlinedIcon />, title: t("auth.featureAlerts"), text: t("auth.featureAlertsText") },
  ];
  const largeField = {
    "& .MuiInputBase-root": { minHeight: 60, fontSize: "1.1rem", borderRadius: 3 },
    "& .MuiInputLabel-root:not(.MuiInputLabel-shrink)": { fontSize: "1.1rem", top: 2 },
  } as const;
  const iconTile = {
    flexShrink: 0,
    width: 44,
    height: 44,
    borderRadius: 2,
    display: "grid",
    placeItems: "center",
    bgcolor: translucent(0.12),
    border: 1,
    borderColor: translucent(0.24),
    color: brandColors.amber,
  } as const;

  return (
    <Box
      sx={{
        minHeight: "100vh",
        backgroundImage: (theme) =>
          `linear-gradient(${theme.direction === "rtl" ? "270deg" : "90deg"}, ${alpha(theme.palette.farm.sidebar, 0.96)} 0%, ${alpha(theme.palette.farm.sidebar, 0.88)} 55%, ${alpha(theme.palette.farm.sidebar, 0.6)} 100%), url(${loginBackdrop})`,
        backgroundPosition: "center",
        backgroundSize: "cover",
        color: "common.white",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Container maxWidth="lg" sx={{ flexGrow: 1, py: { xs: 3, md: 5 } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2} sx={{ mb: { xs: 4, md: 6 } }}>
          <FarmPulseLogo size={compact ? 38 : 48} tone="dark" component="h1" />
          <Stack direction="row" alignItems="center" spacing={1}>
            <LanguageSwitcher onDark />
            <ColorModeSwitcher onDark />
          </Stack>
        </Stack>

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" }, gap: { xs: 5, md: 8 }, alignItems: "start" }}>
          <Box sx={{ order: { xs: 2, md: 1 } }}>
            <Stack spacing={4}>
              <Box>
                <Typography variant="overline" sx={{ color: translucent(0.72), letterSpacing: "0.12em", fontWeight: 700 }}>
                  {t("auth.platform")}
                </Typography>
                <Typography variant="h3" component="h2" sx={{ fontWeight: 800, mt: 1, fontSize: { xs: "1.9rem", md: "2.5rem" }, lineHeight: 1.15 }}>
                  {t("auth.aboutTitle")}
                </Typography>
                <Typography sx={{ mt: 2, color: translucent(0.86), fontSize: "1.05rem", lineHeight: 1.7 }}>{t("auth.aboutText")}</Typography>
              </Box>

              <Stack spacing={2.5} component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>
                {features.map((feature) => (
                  <Stack key={feature.title} component="li" direction="row" spacing={2} alignItems="flex-start">
                    <Box aria-hidden sx={iconTile}>
                      {feature.icon}
                    </Box>
                    <Box>
                      <Typography sx={{ fontWeight: 700 }}>{feature.title}</Typography>
                      <Typography variant="body2" sx={{ color: translucent(0.8), mt: 0.25 }}>
                        {feature.text}
                      </Typography>
                    </Box>
                  </Stack>
                ))}
              </Stack>

              {hasCompanyLocation || hasCompanyContact ? (
                <Paper
                  elevation={0}
                  component="section"
                  aria-labelledby="login-contact-title"
                  sx={{ p: 3, borderRadius: 3, bgcolor: translucent(0.08), border: 1, borderColor: translucent(0.2), color: "inherit" }}
                >
                  <Typography id="login-contact-title" variant="h6" component="h2" sx={{ fontWeight: 700 }}>
                    {t("auth.contactTitle")}
                  </Typography>
                  <Stack spacing={2} sx={{ mt: 2 }}>
                    {hasCompanyLocation ? (
                      <Stack direction="row" spacing={2} alignItems="flex-start">
                        <Box aria-hidden sx={iconTile}>
                          <LocationOnOutlinedIcon />
                        </Box>
                        <Box>
                          <Typography sx={{ fontWeight: 700 }}>
                            {t("auth.officeTitle")} · {company.name}
                          </Typography>
                          <Typography variant="body2" sx={{ color: translucent(0.78) }}>
                            {t("auth.officeSubtitle")}
                          </Typography>
                          <Typography sx={{ mt: 0.5 }}>
                            {company.addressLine}
                            {company.country ? `, ${company.country}` : ""}
                          </Typography>
                          {company.mapUrl ? (
                            <Button
                              href={company.mapUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              variant="contained"
                              disableElevation
                              startIcon={<MapOutlinedIcon />}
                              sx={{
                                mt: 1.5,
                                minHeight: 44,
                                bgcolor: brandColors.amber,
                                color: brandColors.night,
                                fontWeight: 700,
                                "&:hover": { bgcolor: "#F0B558" },
                              }}
                            >
                              {t("auth.viewOnMap")}
                            </Button>
                          ) : null}
                        </Box>
                      </Stack>
                    ) : null}
                    {company.phone ? (
                      <Stack direction="row" spacing={2} alignItems="center">
                        <Box sx={iconTile}>
                          <PhoneOutlinedIcon aria-label={t("auth.phone")} />
                        </Box>
                        <Link href={`tel:${company.phone.replace(/\s+/g, "")}`} color="inherit" underline="hover" dir="ltr">
                          {company.phone}
                        </Link>
                      </Stack>
                    ) : null}
                    {company.email ? (
                      <Stack direction="row" spacing={2} alignItems="center">
                        <Box sx={iconTile}>
                          <EmailOutlinedIcon aria-label={t("auth.email")} />
                        </Box>
                        <Link href={`mailto:${company.email}`} color="inherit" underline="hover" dir="ltr">
                          {company.email}
                        </Link>
                      </Stack>
                    ) : null}
                    {company.hours ? (
                      <Stack direction="row" spacing={2} alignItems="center">
                        <Box sx={iconTile}>
                          <AccessTimeIcon aria-label={t("auth.hours")} />
                        </Box>
                        <Typography>{company.hours}</Typography>
                      </Stack>
                    ) : null}
                  </Stack>
                </Paper>
              ) : null}
            </Stack>
          </Box>

          <Box sx={{ order: { xs: 1, md: 2 }, display: "flex", justifyContent: { md: "flex-end" } }}>
            <Box sx={{ width: "100%", maxWidth: 540, mx: { xs: "auto", md: 0 } }}>
                <Paper elevation={0} sx={{ p: { xs: 3, sm: 5, md: 6 }, borderRadius: 4, border: 1, borderColor: (theme) => alpha(theme.palette.common.white, 0.45), bgcolor: (theme) => alpha(theme.palette.background.paper, 0.95), boxShadow: 12 }}>
                  <Stack
                    component="form"
                    spacing={3}
                    onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
                  >
                    <Box>
                      <Typography variant="h4" component="h2" sx={{ fontWeight: 800, fontSize: { xs: "1.75rem", sm: "2.125rem" } }}>
                        {t("auth.signIn")}
                      </Typography>
                      <Typography color="text.secondary" sx={{ mt: 1, fontSize: "1.05rem" }}>
                        {t("auth.signInSubtitle")}
                      </Typography>
                    </Box>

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
                          sx={largeField}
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
                          sx={largeField}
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
                      sx={{ minHeight: 60, fontSize: "1.1rem", borderRadius: 3, mt: 1 }}
                    >
                      {mutation.isPending ? t("auth.signingIn") : t("auth.submit")}
                    </Button>
                  </Stack>
                </Paper>
            </Box>
          </Box>
        </Box>
      </Container>

      <Box component="footer" sx={{ borderTop: 1, borderColor: translucent(0.16), py: 2.5 }}>
        <Container maxWidth="lg">
          <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1} sx={{ color: translucent(0.72) }}>
            <Typography variant="body2">
              © {new Date().getFullYear()} {company.name}. {t("auth.rights")}
            </Typography>
            <Typography variant="body2">
              {t("auth.madeBy", { company: company.name })}
              {company.addressLine ? ` · ${company.addressLine}` : ""}
            </Typography>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
}
