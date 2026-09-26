import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import DownloadIcon from "@mui/icons-material/Download";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import WifiOffIcon from "@mui/icons-material/WifiOff";
import {
  Alert,
  Box,
  Button,
  Chip,
  Grid,
  IconButton,
  Paper,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  deleteDocument,
  fetchDocumentBlob,
  generateAnimalPdf,
  getAnimalDocuments,
  type GeneratedAnimalPdf,
} from "../../api/documentsApi";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useFormatters } from "../../i18n/format";
import { useAuthStore } from "../../store/authStore";
import type { DocumentType, FarmDocument } from "../../types/documents";
import { isAdministrator, isReadOnly } from "../authentication/access";
import { documentErrorKey, useOnline } from "./documentHelpers";
import { UploadDocumentDialog } from "./UploadDocumentDialog";

const EXTENSIONS = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" } as const;

async function openDocument(document: FarmDocument, download: boolean) {
  const blob = await fetchDocumentBlob(document.id, "file");
  const url = URL.createObjectURL(blob);
  if (download) {
    const link = window.document.createElement("a");
    link.href = url;
    link.download = `${document.number}.${EXTENSIONS[document.mime_type]}`;
    link.click();
  } else {
    window.open(url, "_blank", "noopener");
  }
  // Let the new tab or the download start before freeing the memory.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function Thumbnail({ document }: { document: FarmDocument }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!document.thumbnail_url) return undefined;
    let objectUrl: string | null = null;
    let cancelled = false;
    fetchDocumentBlob(document.id, "thumbnail")
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => setUrl(null));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document.id, document.thumbnail_url]);

  const Icon = document.mime_type === "application/pdf" ? PictureAsPdfOutlinedIcon : ImageOutlinedIcon;
  return (
    <Box
      sx={{
        height: 150,
        borderRadius: 1.5,
        bgcolor: "action.hover",
        display: "grid",
        placeItems: "center",
        overflow: "hidden",
      }}
    >
      {url ? (
        <Box component="img" src={url} alt={t("documents.previewOf", { title: document.title })} sx={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        <Icon sx={{ fontSize: 48, color: "text.secondary" }} aria-hidden />
      )}
    </Box>
  );
}

export function AnimalDocuments({ animalId }: { animalId: string }) {
  const { t } = useTranslation();
  const { enumLabel, formatDate } = useFormatters();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const online = useOnline();
  const [filter, setFilter] = useState<DocumentType | null>(null);
  const [dialog, setDialog] = useState<"upload" | "scan" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<FarmDocument | null>(null);
  const canWrite = !isReadOnly(user);
  const canDeleteAny = isAdministrator(user) || Boolean(user?.roles.some((role) => role.name === "FARM_OWNER"));

  const documents = useQuery({
    queryKey: ["animal-documents", animalId],
    queryFn: () => getAnimalDocuments(animalId),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["animal-documents", animalId] });
  const fail = (error: unknown) => setActionError(t(documentErrorKey(error)));

  const generate = useMutation({
    mutationFn: (kind: GeneratedAnimalPdf) => generateAnimalPdf(animalId, kind),
    onMutate: () => setActionError(null),
    onSuccess: async (created) => {
      await refresh();
      await openDocument(created, false).catch(fail);
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: deleteDocument,
    onMutate: () => setActionError(null),
    onSuccess: async () => {
      setPendingDelete(null);
      await refresh();
    },
    onError: (error) => {
      setPendingDelete(null);
      fail(error);
    },
  });

  const all = documents.data ?? [];
  const types = [...new Set(all.map((document) => document.doc_type))];
  const shown = filter ? all.filter((document) => document.doc_type === filter) : all;

  return (
    <Paper elevation={0} component="section" aria-labelledby="animal-documents-title" sx={{ p: { xs: 2, sm: 2.5 }, border: 1, borderColor: "divider" }}>
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={1.5}>
          <Stack direction="row" spacing={1} alignItems="center">
            <DescriptionOutlinedIcon color="primary" />
            <Typography id="animal-documents-title" variant="h5">{t("documents.title")}</Typography>
          </Stack>
          {canWrite ? (
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              <Button variant="contained" startIcon={<UploadFileIcon />} onClick={() => setDialog("upload")} disabled={!online} sx={{ minHeight: 44 }}>
                {t("documents.add")}
              </Button>
              <Button variant="outlined" startIcon={<PhotoCameraOutlinedIcon />} onClick={() => setDialog("scan")} disabled={!online} sx={{ minHeight: 44 }}>
                {t("documents.scan")}
              </Button>
              <Button variant="outlined" startIcon={<PictureAsPdfOutlinedIcon />} onClick={() => generate.mutate("record")} disabled={!online || generate.isPending} sx={{ minHeight: 44 }}>
                {t("documents.recordPdf")}
              </Button>
              <Button variant="outlined" startIcon={<MenuBookOutlinedIcon />} onClick={() => generate.mutate("health-book")} disabled={!online || generate.isPending} sx={{ minHeight: 44 }}>
                {t("documents.healthBookPdf")}
              </Button>
            </Stack>
          ) : null}
        </Stack>

        {!online ? <Alert severity="info" icon={<WifiOffIcon />}>{t("documents.offline")}</Alert> : null}
        {generate.isPending ? <Alert severity="info">{t("documents.generating")}</Alert> : null}
        {actionError ? <Alert severity="error" onClose={() => setActionError(null)}>{actionError}</Alert> : null}

        {types.length > 1 ? (
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" role="group" aria-label={t("documents.filterLabel")}>
            <Chip label={t("documents.allTypes", { count: all.length })} color={filter === null ? "primary" : "default"} onClick={() => setFilter(null)} sx={{ minHeight: 36 }} />
            {types.map((type) => (
              <Chip key={type} label={enumLabel("documentType", type)} color={filter === type ? "primary" : "default"} onClick={() => setFilter(type)} sx={{ minHeight: 36 }} />
            ))}
          </Stack>
        ) : null}

        {documents.isPending ? (
          <Grid container spacing={2}>
            {[0, 1, 2].map((index) => (
              <Grid item xs={12} sm={6} md={4} key={index}><Skeleton variant="rounded" height={260} /></Grid>
            ))}
          </Grid>
        ) : documents.isError ? (
          <Alert severity="error" action={<Button color="inherit" onClick={() => documents.refetch()}>{t("documents.retry")}</Button>}>{t("documents.loadError")}</Alert>
        ) : shown.length === 0 ? (
          <Typography color="text.secondary">{t("documents.empty")}</Typography>
        ) : (
          <Grid container spacing={2}>
            {shown.map((document) => (
              <Grid item xs={12} sm={6} md={4} key={document.id}>
                <Paper variant="outlined" sx={{ p: 1.5, height: "100%" }}>
                  <Stack spacing={1.25} sx={{ height: "100%" }}>
                    <Thumbnail document={document} />
                    <Box sx={{ flexGrow: 1 }}>
                      <Typography fontWeight={700}>{document.title}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {formatDate(document.document_date)} · {document.number}
                        {document.page_count ? ` · ${t("documents.pages", { count: document.page_count })}` : ""}
                      </Typography>
                      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 0.75 }}>
                        <Chip size="small" label={enumLabel("documentType", document.doc_type)} />
                        {document.source === "GENERATED" ? <Chip size="small" variant="outlined" label={t("documents.generated")} /> : null}
                        {document.source === "SCAN" ? <Chip size="small" variant="outlined" label={t("documents.scanned")} /> : null}
                      </Stack>
                    </Box>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Button size="large" startIcon={<OpenInNewIcon />} onClick={() => openDocument(document, false).catch(fail)} disabled={!online} sx={{ minHeight: 44 }}>
                        {t("documents.open")}
                      </Button>
                      <Tooltip title={t("documents.download")}>
                        <span>
                          <IconButton aria-label={t("documents.download")} onClick={() => openDocument(document, true).catch(fail)} disabled={!online} sx={{ width: 44, height: 44 }}>
                            <DownloadIcon />
                          </IconButton>
                        </span>
                      </Tooltip>
                      {canDeleteAny || document.uploaded_by === user?.id ? (
                        <Tooltip title={t("documents.delete")}>
                          <span>
                            <IconButton
                              aria-label={t("documents.delete")}
                              onClick={() => setPendingDelete(document)}
                              disabled={!online || remove.isPending}
                              sx={{ width: 44, height: 44, ml: "auto" }}
                            >
                              <DeleteOutlineIcon />
                            </IconButton>
                          </span>
                        </Tooltip>
                      ) : null}
                    </Stack>
                  </Stack>
                </Paper>
              </Grid>
            ))}
          </Grid>
        )}
      </Stack>
      <ConfirmDialog
        open={pendingDelete !== null}
        title={t("documents.confirmDeleteTitle")}
        message={t("documents.confirmDelete", { title: pendingDelete?.title ?? "" })}
        confirmLabel={t("documents.delete")}
        cancelLabel={t("documents.cancel")}
        destructive
        pending={remove.isPending}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete.id)}
        onClose={() => setPendingDelete(null)}
      />
      {dialog ? (
        <UploadDocumentDialog
          animalId={animalId}
          mode={dialog}
          onClose={() => setDialog(null)}
          onSaved={async () => {
            setDialog(null);
            await refresh();
          }}
        />
      ) : null}
    </Paper>
  );
}
