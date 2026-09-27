import CloseIcon from "@mui/icons-material/Close";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import { Box, ButtonBase, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CalendarDocument } from "../../api/calendarApi";
import { fetchDocumentBlob } from "../../api/documentsApi";

/** A private file shown from a local blob address, freed when no longer on screen. */
function useBlobUrl(documentId: string, part: "file" | "thumbnail", enabled: boolean): string | null | "error" {
  const [url, setUrl] = useState<string | null | "error">(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let objectUrl: string | null = null;
    let alive = true;
    fetchDocumentBlob(documentId, part)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (alive) setUrl(objectUrl);
      })
      .catch(() => alive && setUrl("error"));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [documentId, part, enabled]);
  return url;
}

function Thumbnail({ document, onOpen }: { document: CalendarDocument; onOpen: () => void }) {
  const url = useBlobUrl(document.id, "thumbnail", document.has_thumbnail);
  const pdf = document.mime_type === "application/pdf";
  return (
    <ButtonBase
      onClick={onOpen}
      aria-label={`${document.title} (${document.number})`}
      sx={{
        width: 128,
        height: 96,
        borderRadius: 1.5,
        overflow: "hidden",
        border: 1,
        borderColor: "divider",
        bgcolor: "action.hover",
        flexShrink: 0,
        position: "relative",
        "&.Mui-focusVisible": { outline: 3, outlineColor: "primary.main" },
      }}
    >
      {url && url !== "error" ? (
        <Box component="img" src={url} alt="" sx={{ width: "100%", height: "100%", objectFit: "contain" }} />
      ) : document.has_thumbnail && url === null ? (
        <CircularProgress size={20} />
      ) : (
        <PictureAsPdfOutlinedIcon color="action" />
      )}
      {pdf ? (
        <Box component="span" sx={{ position: "absolute", insetInlineStart: 4, bottom: 4, px: 0.5, borderRadius: 0.5, fontSize: "0.6875rem", fontWeight: 700, bgcolor: "background.paper" }}>
          PDF
        </Box>
      ) : null}
    </ButtonBase>
  );
}

/** The full image, large; a PDF opens in a new tab (the phone's reader). */
function Viewer({ document, onClose }: { document: CalendarDocument; onClose: () => void }) {
  const { t } = useTranslation();
  const url = useBlobUrl(document.id, "file", true);
  return (
    <Dialog open onClose={onClose} fullScreen>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1, paddingInlineEnd: 1 }}>
        <Typography component="span" variant="h6" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: "anywhere" }}>
          {document.title} · <span dir="ltr">{document.number}</span>
        </Typography>
        <IconButton aria-label={t("vetAct.close")} onClick={onClose} sx={{ width: 44, height: 44 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ display: "grid", placeItems: "center", p: 1 }}>
        {url === null ? <CircularProgress /> : null}
        {url === "error" ? <Typography color="error">{t("calendar.documentError")}</Typography> : null}
        {url && url !== "error" ? (
          document.mime_type === "application/pdf" ? (
            <Box component="iframe" src={url} title={document.title} sx={{ width: "100%", height: "100%", minHeight: "80vh", border: 0 }} />
          ) : (
            <Box component="img" src={url} alt={document.title} sx={{ maxWidth: "100%", maxHeight: "85vh", objectFit: "contain" }} />
          )
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** The documents of an act, as thumbnails on its calendar line. */
export function ActDocuments({ documents }: { documents: CalendarDocument[] }) {
  const [open, setOpen] = useState<CalendarDocument | null>(null);
  if (!documents.length) return null;
  return (
    <>
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
        {documents.map((document) => (
          <Thumbnail key={document.id} document={document} onOpen={() => setOpen(document)} />
        ))}
      </Stack>
      {open ? <Viewer document={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
