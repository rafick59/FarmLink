import EventNoteOutlinedIcon from "@mui/icons-material/EventNoteOutlined";
import LoginIcon from "@mui/icons-material/Login";
import LogoutIcon from "@mui/icons-material/Logout";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import { Alert, Box, Button, Chip, CircularProgress, Container, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Skeleton, Stack, TextField, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { fetchPassageImage, getCameras, getFarmEvents, type FarmEvent } from "../api/camerasApi";
import { getFarmZones } from "../api/farmApi";
import { getFarms } from "../api/operationsApi";
import { isAdministrator } from "../features/authentication/access";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";

const REFRESH_MS = 4000;
type Period = "today" | "week";

/** The blurred frame of a passage (detection framed), fetched with the session. */
function usePassageFrame(farmId: string, event: FarmEvent | null) {
  const picture = useQuery({
    queryKey: ["passage-image", event?.id],
    queryFn: () => fetchPassageImage(farmId, event?.id ?? ""),
    enabled: Boolean(event?.has_image && farmId),
    staleTime: Infinity,
    retry: 1,
  });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!picture.data) return undefined;
    const objectUrl = URL.createObjectURL(picture.data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [picture.data]);
  return { url, loading: Boolean(event?.has_image) && picture.isPending, failed: picture.isError };
}

function useEventText(zoneName: Map<string, string>) {
  const { t } = useTranslation();
  return (event: FarmEvent) => {
    const entering = event.direction === "entree";
    const zone = zoneName.get(entering ? event.zone_to_id : event.zone_from_id) ?? "";
    const direction = t(entering ? "notifications.passage.entree" : "notifications.passage.sortie");
    const subject = t(`notifications.passage.subjects.${event.kind}`, { defaultValue: event.kind });
    return {
      title: zone ? `${direction} — ${zone}` : direction,
      body: [subject, event.line_name, event.camera_name ? t("notifications.passage.camera", { name: event.camera_name }) : ""].filter(Boolean).join(" · "),
    };
  };
}

function EventCard({ farmId, event, fresh, text, onOpen }: { farmId: string; event: FarmEvent; fresh: boolean; text: { title: string; body: string }; onOpen: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { formatDateTime } = useFormatters();
  const frame = usePassageFrame(farmId, event);
  const entering = event.direction === "entree";
  const tone = entering ? theme.palette.success : theme.palette.warning;
  return (
    <Paper
      variant="outlined"
      sx={{
        overflow: "hidden",
        borderRadius: 3,
        borderColor: fresh ? tone.main : "divider",
        boxShadow: fresh ? `0 0 0 3px ${alpha(tone.main, 0.3)}` : "none",
        transition: "box-shadow 600ms ease, border-color 600ms ease",
      }}
    >
      <Box
        component={frame.url ? "button" : "div"}
        type={frame.url ? "button" : undefined}
        onClick={frame.url ? onOpen : undefined}
        aria-label={frame.url ? t("events.openFrame") : undefined}
        sx={{ all: "unset", display: "block", position: "relative", width: "100%", aspectRatio: "16 / 9", bgcolor: alpha(tone.main, 0.1), cursor: frame.url ? "zoom-in" : "default" }}
      >
        {frame.url ? (
          <>
            <Box component="img" src={frame.url} alt={t("notifications.passage.imageAlt", { title: text.title })} sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            <ZoomInIcon sx={{ position: "absolute", insetInlineEnd: 8, bottom: 8, color: "common.white", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.6))" }} />
          </>
        ) : frame.loading ? (
          <Skeleton variant="rectangular" sx={{ width: "100%", height: "100%" }} />
        ) : (
          <Stack sx={{ height: "100%" }} alignItems="center" justifyContent="center" spacing={0.5}>
            {entering ? <LoginIcon sx={{ fontSize: 40, color: tone.main }} /> : <LogoutIcon sx={{ fontSize: 40, color: tone.main }} />}
            <Typography variant="caption" color="text.secondary">{frame.failed ? t("notifications.passage.imageGone") : t("notifications.passage.noImage")}</Typography>
          </Stack>
        )}
        {fresh ? <Chip size="small" color={entering ? "success" : "warning"} label={t("events.new")} sx={{ position: "absolute", top: 8, insetInlineStart: 8, fontWeight: 800 }} /> : null}
      </Box>
      <Stack spacing={0.5} sx={{ p: 1.5 }}>
        <Stack direction="row" spacing={0.75} alignItems="center">
          {entering ? <LoginIcon sx={{ fontSize: 20, color: tone.main }} /> : <LogoutIcon sx={{ fontSize: 20, color: tone.main }} />}
          <Typography fontWeight={800} sx={{ overflowWrap: "anywhere" }}>{text.title}</Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{text.body}</Typography>
        <Typography variant="caption" color="text.secondary">
          {formatDateTime(event.occurred_at)} · {t("events.confidence", { value: Math.round(event.confidence * 100) })}
        </Typography>
      </Stack>
    </Paper>
  );
}

function FrameDialog({ farmId, event, text, onClose }: { farmId: string; event: FarmEvent | null; text: { title: string; body: string } | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { formatDateTime } = useFormatters();
  const frame = usePassageFrame(farmId, event);
  if (!event || !text) return null;
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>{text.title}</DialogTitle>
      <DialogContent>
        <Typography color="text.secondary" sx={{ mb: 1.5 }}>{text.body} · {formatDateTime(event.occurred_at)}</Typography>
        {frame.url ? (
          <Box component="img" src={frame.url} alt={t("notifications.passage.imageAlt", { title: text.title })} sx={{ width: "100%", borderRadius: 2, display: "block" }} />
        ) : (
          <Typography>{frame.failed ? t("notifications.passage.imageGone") : t("notifications.passage.noImage")}</Typography>
        )}
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>{t("events.frameHelp")}</Typography>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>{t("notifications.passage.close")}</Button></DialogActions>
    </Dialog>
  );
}

/** For the tests (platform administrator): every line passage of a farm, live, with the
 * frame of the moment (detection framed, people blurred). */
export function EventsPage() {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const administrator = isAdministrator(user);
  const [farmId, setFarmId] = useState("");
  const [period, setPeriod] = useState<Period>("today");
  const [cameraId, setCameraId] = useState("");
  const [direction, setDirection] = useState<"" | "entree" | "sortie">("");
  const [opened, setOpened] = useState<FarmEvent | null>(null);

  const farms = useQuery({ queryKey: ["operations", "farms", false], queryFn: getFarms, enabled: administrator });
  useEffect(() => {
    if (!farmId && farms.data?.length) setFarmId(farms.data[0].id);
  }, [farmId, farms.data]);
  const cameras = useQuery({ queryKey: ["cameras", farmId], queryFn: () => getCameras(farmId), enabled: Boolean(farmId), retry: false });
  const zones = useQuery({ queryKey: ["farm-zones", farmId], queryFn: () => getFarmZones(farmId), enabled: Boolean(farmId) });
  const zoneName = useMemo(() => new Map((zones.data ?? []).map((zone) => [zone.id, zone.name])), [zones.data]);
  const from = useMemo(() => (period === "week" ? new Date(Date.now() - 7 * 86400_000).toISOString() : undefined), [period]);
  const events = useQuery({
    queryKey: ["farm-events", farmId, from, cameraId, direction],
    queryFn: () => getFarmEvents(farmId, { from, camera_id: cameraId || undefined, direction: direction || undefined, limit: 120 }),
    enabled: Boolean(farmId),
    refetchInterval: REFRESH_MS,
    retry: false,
  });
  const describe = useEventText(zoneName);

  // The passages that arrived since the page was opened are highlighted for a while.
  const known = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    known.current = null;
    setFresh(new Set());
  }, [farmId, from, cameraId, direction]);
  useEffect(() => {
    const list = events.data?.events;
    if (!list) return undefined;
    if (known.current === null) {
      known.current = new Set(list.map((event) => event.id));
      return undefined;
    }
    const arrived = list.filter((event) => !known.current?.has(event.id)).map((event) => event.id);
    if (arrived.length === 0) return undefined;
    arrived.forEach((id) => known.current?.add(id));
    setFresh((current) => new Set([...current, ...arrived]));
    const timer = window.setTimeout(() => setFresh((current) => new Set([...current].filter((id) => !arrived.includes(id)))), 15000);
    return () => window.clearTimeout(timer);
  }, [events.data]);

  if (!administrator) return <Container sx={{ py: 8 }}><Alert severity="error">{t("events.onlyAdmins")}</Alert></Container>;

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={2.5}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <EventNoteOutlinedIcon color="primary" />
            <Typography variant="h4" component="h1">{t("events.title")}</Typography>
            {events.isSuccess ? <Chip size="small" color="error" label={t("events.live")} sx={{ fontWeight: 800 }} /> : null}
          </Stack>
          <Typography color="text.secondary" sx={{ mt: 1 }}>{t("events.description")}</Typography>
        </Box>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
          <TextField select label={t("events.farm")} value={farmId} onChange={(event) => { setFarmId(event.target.value); setCameraId(""); }} sx={{ minWidth: 240 }}>
            {(farms.data ?? []).map((farm) => <MenuItem key={farm.id} value={farm.id}>{farm.name}</MenuItem>)}
          </TextField>
          <TextField select label={t("events.period")} value={period} onChange={(event) => setPeriod(event.target.value as Period)} sx={{ minWidth: 180 }}>
            <MenuItem value="today">{t("events.today")}</MenuItem>
            <MenuItem value="week">{t("events.week")}</MenuItem>
          </TextField>
          <TextField select label={t("events.camera")} value={cameraId} onChange={(event) => setCameraId(event.target.value)} sx={{ minWidth: 220 }}>
            <MenuItem value=""><em>{t("events.allCameras")}</em></MenuItem>
            {(cameras.data ?? []).map((camera) => <MenuItem key={camera.id} value={camera.id}>{camera.nom}</MenuItem>)}
          </TextField>
          <TextField select label={t("events.direction")} value={direction} onChange={(event) => setDirection(event.target.value as "" | "entree" | "sortie")} sx={{ minWidth: 180 }}>
            <MenuItem value=""><em>{t("events.both")}</em></MenuItem>
            <MenuItem value="entree">{t("notifications.passage.entree")}</MenuItem>
            <MenuItem value="sortie">{t("notifications.passage.sortie")}</MenuItem>
          </TextField>
        </Stack>
        {events.data ? (
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Chip icon={<LoginIcon />} color="success" variant="outlined" label={t("events.entries", { count: events.data.totals.entrees })} />
            <Chip icon={<LogoutIcon />} color="warning" variant="outlined" label={t("events.exits", { count: events.data.totals.sorties })} />
          </Stack>
        ) : null}
        {farms.isPending || (farmId && events.isPending) ? <CircularProgress aria-label={t("events.loading")} /> : null}
        {events.isError ? <Alert severity="warning">{t("events.unavailable")}</Alert> : null}
        {events.data && events.data.events.length === 0 ? (
          <Paper variant="outlined" sx={{ p: 4, textAlign: "center", borderRadius: 3 }}>
            <EventNoteOutlinedIcon sx={{ fontSize: 48, color: "text.secondary" }} />
            <Typography color="text.secondary" sx={{ mt: 1 }}>{t("events.empty")}</Typography>
          </Paper>
        ) : null}
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(3, 1fr)", xl: "repeat(4, 1fr)" } }}>
          {(events.data?.events ?? []).map((event) => (
            <EventCard key={event.id} farmId={farmId} event={event} fresh={fresh.has(event.id)} text={describe(event)} onOpen={() => setOpened(event)} />
          ))}
        </Box>
      </Stack>
      <FrameDialog farmId={farmId} event={opened} text={opened ? describe(opened) : null} onClose={() => setOpened(null)} />
    </Container>
  );
}
