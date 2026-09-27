import AttachFileIcon from "@mui/icons-material/AttachFile";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import { Box, Button, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CalendarDocument } from "../../api/calendarApi";
import { fetchDocumentBlob } from "../../api/documentsApi";

/** A private file shown from a local blob address, freed when no longer on screen. */
function useBlobUrl(documentId: string): string | null | "error" {
  const [url, setUrl] = useState<string | null | "error">(null);
  useEffect(() => {
    let objectUrl: string | null = null;
    let alive = true;
    setUrl(null);
    fetchDocumentBlob(documentId, "file")
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (alive) setUrl(objectUrl);
      })
      .catch(() => alive && setUrl("error"));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [documentId]);
  return url;
}

/** The documents of an act, one after the other, large; a PDF in the viewer. */
function Viewer({ documents, onClose }: { documents: CalendarDocument[]; onClose: () => void }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const document = documents[index];
  const url = useBlobUrl(document.id);
  const several = documents.length > 1;
  const flip = { transform: (theme: { direction: string }) => (theme.direction === "rtl" ? "scaleX(-1)" : undefined) };
  return (
    <Dialog open onClose={onClose} fullScreen>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1, paddingInlineEnd: 1 }}>
        <Typography component="span" variant="h6" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: "anywhere" }}>
          {document.title} · <Box component="bdi" dir="ltr">{document.number}</Box>
          {several ? <Typography component="span" color="text.secondary"> ({index + 1}/{documents.length})</Typography> : null}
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
            <Box component="iframe" src={url} title={document.title} sx={{ width: "100%", height: "100%", minHeight: "78vh", border: 0 }} />
          ) : (
            <Box component="img" src={url} alt={document.title} sx={{ maxWidth: "100%", maxHeight: "80vh", objectFit: "contain" }} />
          )
        ) : null}
      </DialogContent>
      {several ? (
        <Stack direction="row" justifyContent="space-between" sx={{ p: 1.5 }}>
          <Button startIcon={<ChevronLeftIcon sx={flip} />} disabled={index === 0} onClick={() => setIndex(index - 1)} sx={{ minHeight: 44 }}>
            {t("calendar.previousDocument")}
          </Button>
          <Button endIcon={<ChevronRightIcon sx={flip} />} disabled={index === documents.length - 1} onClick={() => setIndex(index + 1)} sx={{ minHeight: 44 }}>
            {t("calendar.nextDocument")}
          </Button>
        </Stack>
      ) : null}
    </Dialog>
  );
}

/** A small paperclip with the number of documents; a touch opens them. */
export function ActDocuments({ documents }: { documents: CalendarDocument[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!documents.length) return null;
  return (
    <>
      <Button
        size="small"
        variant="text"
        onClick={() => setOpen(true)}
        startIcon={<AttachFileIcon sx={{ fontSize: "1.1rem !important" }} />}
        aria-label={t("calendar.openDocuments", { count: documents.length })}
        sx={{ minWidth: 44, minHeight: 44, px: 1, flexShrink: 0, fontWeight: 700 }}
      >
        {documents.length}
      </Button>
      {open ? <Viewer documents={documents} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
