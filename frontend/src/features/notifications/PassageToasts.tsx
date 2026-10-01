import CloseIcon from "@mui/icons-material/Close";
import LoginIcon from "@mui/icons-material/Login";
import LogoutIcon from "@mui/icons-material/Logout";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Paper, Skeleton, Stack, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { AppNotification } from "../../api/notificationsApi";
import { fetchPassageImage } from "../../api/camerasApi";
import { useFormatters } from "../../i18n/format";
import { useNotificationText } from "./useNotificationText";

const SHOWN = 3; // at most three toasts on the screen, the others wait in the bell
const SECONDS = 8;

/** The blurred picture of a passage, fetched with the session (members only). */
function usePassageImage(notification: AppNotification) {
  const passageId = String(notification.data.passage_id ?? "");
  const wanted = Boolean(notification.farm_id && passageId && notification.data.image_url);
  const picture = useQuery({
    queryKey: ["passage-image", passageId],
    queryFn: () => fetchPassageImage(notification.farm_id ?? "", passageId),
    enabled: wanted,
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
  return { wanted, url, loading: wanted && picture.isPending, failed: picture.isError };
}

function PassageToast({ notification, onClose, onZoom }: { notification: AppNotification; onClose: () => void; onZoom: (notification: AppNotification) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const navigate = useNavigate();
  const describe = useNotificationText();
  const { formatTime } = useFormatters();
  const { title, body } = describe(notification);
  const image = usePassageImage(notification);
  const entering = notification.data.direction === "entree";
  const tone = entering ? theme.palette.success : theme.palette.warning;
  const [paused, setPaused] = useState(false);

  // Gone after 8 s, unless the finger or the mouse is on it.
  useEffect(() => {
    if (paused) return undefined;
    const timer = window.setTimeout(onClose, SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [paused, onClose]);

  const occurredAt = String(notification.data.occurred_at ?? notification.created_at);
  return (
    <Paper
      role="status"
      aria-live="polite"
      elevation={8}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      sx={{
        width: { xs: "calc(100vw - 32px)", sm: 400 },
        overflow: "hidden",
        borderRadius: 3,
        borderInlineStart: 5,
        borderColor: tone.main,
        pointerEvents: "auto",
      }}
    >
      <Stack direction="row" spacing={1.5} sx={{ p: 1.25 }}>
        <Box
          component={image.url ? "button" : "div"}
          type={image.url ? "button" : undefined}
          onClick={image.url ? () => onZoom(notification) : undefined}
          aria-label={image.url ? t("notifications.passage.seeImage") : undefined}
          sx={{
            all: "unset",
            position: "relative",
            flexShrink: 0,
            width: 112,
            height: 84,
            borderRadius: 2,
            overflow: "hidden",
            bgcolor: alpha(tone.main, 0.12),
            display: "grid",
            placeItems: "center",
            cursor: image.url ? "zoom-in" : "default",
            "&:focus-visible": { outline: `3px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
          }}
        >
          {image.url ? (
            <>
              <Box component="img" src={image.url} alt={t("notifications.passage.imageAlt", { title })} sx={{ width: "100%", height: "100%", objectFit: "cover" }} />
              <ZoomInIcon sx={{ position: "absolute", insetInlineEnd: 4, bottom: 4, fontSize: 18, color: "common.white", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.6))" }} />
            </>
          ) : image.loading ? (
            <Skeleton variant="rectangular" width={112} height={84} />
          ) : entering ? (
            <LoginIcon sx={{ fontSize: 36, color: tone.main }} />
          ) : (
            <LogoutIcon sx={{ fontSize: 36, color: tone.main }} />
          )}
        </Box>
        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
          <Stack direction="row" alignItems="flex-start" spacing={0.5}>
            <Box sx={{ minWidth: 0, flexGrow: 1 }}>
              <Stack direction="row" alignItems="center" spacing={0.75}>
                {entering ? <LoginIcon sx={{ fontSize: 20, color: tone.main }} /> : <LogoutIcon sx={{ fontSize: 20, color: tone.main }} />}
                <Typography fontWeight={800} sx={{ overflowWrap: "anywhere", lineHeight: 1.25 }}>{title}</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere", mt: 0.25 }}>
                {body}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {formatTime(occurredAt)}
                {image.url ? ` · ${t("notifications.passage.blurred")}` : image.failed ? ` · ${t("notifications.passage.imageGone")}` : ""}
              </Typography>
            </Box>
            <IconButton size="small" aria-label={t("notifications.passage.close")} onClick={onClose} sx={{ mt: -0.5, mr: -0.5 }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
          <Stack direction="row" spacing={0.5} sx={{ mt: 0.75 }} useFlexGap flexWrap="wrap">
            {image.url ? (
              <Button size="small" variant="text" startIcon={<ZoomInIcon />} onClick={() => onZoom(notification)} sx={{ minHeight: 36 }}>
                {t("notifications.passage.seeImage")}
              </Button>
            ) : null}
            <Button
              size="small"
              variant="text"
              startIcon={<VideocamOutlinedIcon />}
              onClick={() => { onClose(); navigate(notification.link ?? "/cameras"); }}
              sx={{ minHeight: 36 }}
            >
              {t("notifications.passage.seeCamera")}
            </Button>
          </Stack>
        </Box>
      </Stack>
    </Paper>
  );
}

function PassageImageDialog({ notification, onClose }: { notification: AppNotification | null; onClose: () => void }) {
  const { t } = useTranslation();
  const describe = useNotificationText();
  const { formatDateTime } = useFormatters();
  const image = usePassageImage(notification ?? ({ data: {}, farm_id: null } as unknown as AppNotification));
  if (!notification) return null;
  const { title, body } = describe(notification);
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>{title}</DialogTitle>
      <DialogContent>
        <Typography color="text.secondary" sx={{ mb: 1.5 }}>
          {body} · {formatDateTime(String(notification.data.occurred_at ?? notification.created_at))}
        </Typography>
        {image.url ? (
          <Box component="img" src={image.url} alt={t("notifications.passage.imageAlt", { title })} sx={{ width: "100%", borderRadius: 2, display: "block" }} />
        ) : (
          <Typography>{image.failed ? t("notifications.passage.imageGone") : t("notifications.passage.noImage")}</Typography>
        )}
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>{t("notifications.passage.blurred")}</Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("notifications.passage.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * The camera passages as they happen (entrée / sortie), with their picture: one toast per
 * passage, at most three on the screen; the others are in the bell (« +N »).
 */
export function PassageToasts() {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<AppNotification[]>([]);
  const [zoomed, setZoomed] = useState<AppNotification | null>(null);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    const onNotification = (event: Event) => {
      const notification = (event as CustomEvent<AppNotification>).detail;
      if (notification?.kind !== "CAMERA_PASSAGE" || seen.current.has(notification.id)) return;
      seen.current.add(notification.id);
      setToasts((current) => [notification, ...current].slice(0, 50));
    };
    window.addEventListener("farmpulse:notification", onNotification);
    return () => window.removeEventListener("farmpulse:notification", onNotification);
  }, []);

  const close = useCallback((id: string) => setToasts((current) => current.filter((item) => item.id !== id)), []);
  const shown = toasts.slice(0, SHOWN);
  const waiting = toasts.length - shown.length;

  return (
    <>
      <Stack
        spacing={1}
        sx={{
          position: "fixed",
          // Above the page and the menus, below the dialogs (never hides their buttons).
          zIndex: (theme) => theme.zIndex.drawer + 1,
          bottom: { xs: 16, sm: 24 },
          insetInlineEnd: { xs: 16, sm: 24 },
          pointerEvents: "none",
          alignItems: "flex-end",
        }}
      >
        {waiting > 0 ? (
          <Paper elevation={4} sx={{ px: 1.5, py: 0.5, borderRadius: 5, pointerEvents: "auto" }}>
            <Typography variant="body2" fontWeight={700}>{t("notifications.passage.more", { count: waiting })}</Typography>
          </Paper>
        ) : null}
        {shown
          .slice()
          .reverse()
          .map((notification) => (
            <PassageToast key={notification.id} notification={notification} onClose={() => close(notification.id)} onZoom={setZoomed} />
          ))}
      </Stack>
      <PassageImageDialog notification={zoomed} onClose={() => setZoomed(null)} />
    </>
  );
}
