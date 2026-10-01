import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import AssignmentOutlinedIcon from "@mui/icons-material/AssignmentOutlined";
import MedicalServicesOutlinedIcon from "@mui/icons-material/MedicalServicesOutlined";
import NotificationsNoneOutlinedIcon from "@mui/icons-material/NotificationsNoneOutlined";
import {
  Alert,
  Badge,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Popover,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from "../../api/notificationsApi";
import { useFormatters } from "../../i18n/format";
import { showPhoneNotification, syncPushSubscription } from "./phoneNotifications";
import { useLiveEvents } from "./useLiveEvents";
import { useNotificationText } from "./useNotificationText";

/** Bell of the top bar: unread count, the list, and a message when one arrives. */
export function NotificationBell() {
  const { t, i18n } = useTranslation();
  const { formatDateTime } = useFormatters();
  const describe = useNotificationText();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const latest = useLiveEvents();
  const [toast, setToast] = useState<AppNotification | null>(null);

  useEffect(() => {
    if (!latest) return;
    // A camera passage has its own toast, with its picture (PassageToasts).
    if (latest.kind !== "CAMERA_PASSAGE") setToast(latest);
    const { title, body } = describe(latest);
    void showPhoneNotification(title, body, latest.id, latest.link);
    // Only for a new notification, not when the language changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest]);

  useEffect(() => {
    void syncPushSubscription(i18n.language);
  }, [i18n.language]);

  const inbox = useQuery({ queryKey: ["notifications"], queryFn: getNotifications, refetchInterval: 120_000 });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const readOne = useMutation({ mutationFn: markNotificationRead, onSuccess: refresh });
  const readAll = useMutation({ mutationFn: markAllNotificationsRead, onSuccess: refresh });
  const unread = inbox.data?.unread_count ?? 0;

  const open = (notification: AppNotification) => {
    if (!notification.read_at) readOne.mutate(notification.id);
    setAnchor(null);
    setToast(null);
    if (notification.link) navigate(notification.link);
  };

  return (
    <>
      <IconButton
        aria-label={t("notifications.bell", { count: unread })}
        color="inherit"
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{ width: 44, height: 44 }}
      >
        <Badge badgeContent={unread} color="error" max={99}>
          <NotificationsNoneOutlinedIcon />
        </Badge>
      </IconButton>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { width: { xs: "calc(100vw - 32px)", sm: 400 }, maxHeight: "70vh" } } }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: "divider" }}>
          <Typography variant="h6" component="h2">{t("notifications.title")}</Typography>
          {unread > 0 ? (
            <Button size="small" onClick={() => readAll.mutate()} disabled={readAll.isPending}>{t("notifications.readAll")}</Button>
          ) : null}
        </Stack>
        {inbox.isPending ? <Stack alignItems="center" sx={{ p: 3 }}><CircularProgress size={24} /></Stack> : null}
        {inbox.isError ? <Alert severity="error" sx={{ m: 2 }}>{t("notifications.loadError")}</Alert> : null}
        {inbox.data?.items.length === 0 ? <Typography color="text.secondary" sx={{ p: 2 }}>{t("notifications.empty")}</Typography> : null}
        <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>
          {(inbox.data?.items ?? []).map((notification) => {
            const { title, body } = describe(notification);
            const Icon = notification.kind === "CAMERA_PASSAGE" ? VideocamOutlinedIcon : notification.kind.startsWith("VET_") ? MedicalServicesOutlinedIcon : AssignmentOutlinedIcon;
            return (
              <Box component="li" key={notification.id}>
                <Box
                  component="button"
                  type="button"
                  onClick={() => open(notification)}
                  sx={{
                    all: "unset",
                    boxSizing: "border-box",
                    width: "100%",
                    display: "flex",
                    gap: 1.5,
                    px: 2,
                    py: 1.5,
                    cursor: "pointer",
                    borderBottom: 1,
                    borderColor: "divider",
                    bgcolor: notification.read_at ? "transparent" : "action.selected",
                    "&:hover": { bgcolor: "action.hover" },
                    "&:focus-visible": { outline: 3, outlineColor: "primary.main", outlineOffset: -3 },
                  }}
                >
                  <Icon color={notification.read_at ? "disabled" : "primary"} sx={{ mt: 0.25 }} aria-hidden />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography fontWeight={notification.read_at ? 500 : 800}>{title}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{body}</Typography>
                    <Typography variant="caption" color="text.secondary">{formatDateTime(notification.created_at)}</Typography>
                  </Box>
                </Box>
              </Box>
            );
          })}
        </Box>
      </Popover>
      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={8000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        {toast ? (
          <Alert
            severity="info"
            onClose={() => setToast(null)}
            action={toast.link ? <Button color="inherit" size="small" onClick={() => open(toast)}>{t("notifications.see")}</Button> : undefined}
            sx={{ width: "100%" }}
          >
            <strong>{describe(toast).title}</strong> — {describe(toast).body}
          </Alert>
        ) : undefined}
      </Snackbar>
    </>
  );
}
