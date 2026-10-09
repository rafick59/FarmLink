import ZoomInIcon from "@mui/icons-material/ZoomIn";
import ZoomOutIcon from "@mui/icons-material/ZoomOut";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Slider,
  Stack,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { useEffect, useId, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { useTranslation } from "react-i18next";

import { clampOffset, clampZoom, cropToBlob, MAX_ZOOM, MIN_ZOOM, scaleFor, type Point } from "./avatarCrop";

type Props = {
  /** The chosen photo; null = the dialog is closed. */
  file: File | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (photo: Blob) => void;
};

const FRAME_MAX = 320;

/** Right after choosing a photo: place it in a square (drag, zoom), then send that square. */
export function AvatarCropDialog({ file, pending, onCancel, onConfirm }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("sm"));
  const titleId = useId();
  const frame = phone ? Math.min(FRAME_MAX, (typeof window === "undefined" ? FRAME_MAX : window.innerWidth) - 48) : FRAME_MAX;

  const [source, setSource] = useState<string | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [cropping, setCropping] = useState(false);
  // Fingers or mouse on the picture: one moves it, two pinch to zoom.
  const pointers = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);

  useEffect(() => {
    setImage(null);
    setFailed(false);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    if (!file) {
      setSource(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setSource(url);
    const picture = new Image();
    picture.onload = () => setImage(picture);
    picture.onerror = () => setFailed(true);
    picture.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const size = image ? { width: image.naturalWidth, height: image.naturalHeight } : null;
  const applyZoom = (next: number) => {
    if (!size) return;
    const value = clampZoom(next);
    setZoom(value);
    setOffset((current) => clampOffset(current, size, frame, value));
  };
  const moveBy = (dx: number, dy: number) => {
    if (!size) return;
    setOffset((current) => clampOffset({ x: current.x + dx, y: current.y + dy }, size, frame, zoom));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    }
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, current);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      applyZoom((pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(1, pinch.current.distance));
    } else if (pointers.current.size === 1) {
      moveBy(current.x - previous.x, current.y - previous.y);
    }
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const onWheel = (event: WheelEvent<HTMLDivElement>) => applyZoom(zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1));

  const confirm = async () => {
    if (!image || !file) return;
    setCropping(true);
    try {
      onConfirm(await cropToBlob(image, frame, zoom, offset, file.type));
    } catch {
      setFailed(true);
    } finally {
      setCropping(false);
    }
  };

  const scale = size ? scaleFor(size, frame, zoom) : 1;
  const busy = pending || cropping;

  return (
    <Dialog open={Boolean(file)} onClose={busy ? undefined : onCancel} fullScreen={phone} aria-labelledby={titleId}>
      <DialogTitle id={titleId}>{t("profile.cropTitle")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} alignItems="center">
          <Typography variant="body2" color="text.secondary" sx={{ alignSelf: "stretch" }}>
            {t("profile.cropHelp")}
          </Typography>
          <Box
            role="img"
            aria-label={t("profile.cropArea")}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
            sx={{
              position: "relative",
              width: frame,
              height: frame,
              overflow: "hidden",
              borderRadius: 2,
              bgcolor: "action.hover",
              cursor: image ? "grab" : "default",
              touchAction: "none", // the page must not scroll or zoom while the photo is moved
              userSelect: "none",
              "&:active": { cursor: image ? "grabbing" : "default" },
            }}
          >
            {source && size ? (
              <Box
                component="img"
                src={source}
                alt=""
                draggable={false}
                sx={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: size.width * scale,
                  height: size.height * scale,
                  maxWidth: "none",
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                  pointerEvents: "none",
                }}
              />
            ) : null}
            {!image && !failed ? (
              <CircularProgress size={32} sx={{ position: "absolute", inset: 0, m: "auto" }} />
            ) : null}
            {/* The round photo as it will be shown; the corners stay in the sent square. */}
            <Box
              aria-hidden
              sx={{
                position: "absolute",
                inset: 0,
                borderRadius: "50%",
                boxShadow: `0 0 0 ${frame}px ${alpha(theme.palette.common.black, 0.45)}`,
                outline: `2px solid ${alpha(theme.palette.common.white, 0.9)}`,
                pointerEvents: "none",
              }}
            />
          </Box>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: frame, maxWidth: "100%" }}>
            <ZoomOutIcon color="action" />
            <Slider
              aria-label={t("profile.zoom")}
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              disabled={!image || busy}
              onChange={(_, value) => applyZoom(value as number)}
            />
            <ZoomInIcon color="action" />
          </Stack>
          {failed ? <Alert severity="error" sx={{ alignSelf: "stretch" }}>{t("profile.cropError")}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Button onClick={onCancel} disabled={busy} sx={{ minHeight: 44 }}>
          {t("profile.cropCancel")}
        </Button>
        <Button
          variant="contained"
          onClick={() => void confirm()}
          disabled={!image || busy}
          startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
          sx={{ minHeight: 44 }}
        >
          {t("profile.cropConfirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
