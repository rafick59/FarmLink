import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { scanAnimalDocument, uploadAnimalDocument } from "../../api/documentsApi";
import { useFormatters } from "../../i18n/format";
import { DOCUMENT_TYPES, type DocumentType } from "../../types/documents";
import {
  ACCEPTED_FILES,
  MAX_SCAN_PHOTOS,
  MAX_UPLOAD_BYTES,
  documentErrorKey,
} from "./documentHelpers";

type Props = {
  animalId: string;
  mode: "upload" | "scan";
  onClose: () => void;
  onSaved: () => void;
};

export function UploadDocumentDialog({ animalId, mode, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  const { enumLabel, todayIsoDate } = useFormatters();
  const [files, setFiles] = useState<File[]>([]);
  const [docType, setDocType] = useState<DocumentType>(mode === "scan" ? "PRESCRIPTION" : "OTHER");
  const [title, setTitle] = useState("");
  const [documentDate, setDocumentDate] = useState(todayIsoDate());
  const [tags, setTags] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const details = { doc_type: docType, title: title.trim(), document_date: documentDate, tags };
      return mode === "scan"
        ? scanAnimalDocument(animalId, files, details)
        : uploadAnimalDocument(animalId, files[0], details);
    },
    onSuccess: onSaved,
    onError: (failure) => setError(t(documentErrorKey(failure))),
  });

  const choose = (chosen: FileList | null) => {
    setError(null);
    const list = Array.from(chosen ?? []);
    if (list.some((file) => file.size > MAX_UPLOAD_BYTES)) {
      setError(t("documents.errors.tooLarge"));
      return;
    }
    if (mode === "scan" && list.length > MAX_SCAN_PHOTOS) {
      setError(t("documents.errors.tooManyPhotos", { count: MAX_SCAN_PHOTOS }));
      return;
    }
    setFiles(list);
    if (!title && list[0]) setTitle(list[0].name.replace(/\.[^.]+$/, "").slice(0, 200));
  };

  const valid = files.length > 0 && title.trim().length >= 2 && Boolean(documentDate) && documentDate <= todayIsoDate();

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{mode === "scan" ? t("documents.scanTitle") : t("documents.addTitle")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {mode === "scan" ? <Typography color="text.secondary">{t("documents.scanHelp")}</Typography> : null}
          <Button
            component="label"
            variant="outlined"
            startIcon={mode === "scan" ? <PhotoCameraOutlinedIcon /> : <UploadFileIcon />}
            sx={{ minHeight: 56 }}
          >
            {mode === "scan" ? t("documents.takePhotos") : t("documents.chooseFile")}
            <input
              hidden
              type="file"
              accept={mode === "scan" ? "image/jpeg,image/png" : ACCEPTED_FILES}
              multiple={mode === "scan"}
              capture={mode === "scan" ? "environment" : undefined}
              onChange={(event) => choose(event.target.files)}
            />
          </Button>
          {files.length > 0 ? (
            <Typography variant="body2" color="text.secondary">
              {mode === "scan"
                ? t("documents.photosChosen", { count: files.length })
                : files[0].name}
            </Typography>
          ) : null}
          <TextField select label={t("documents.type")} value={docType} onChange={(event) => setDocType(event.target.value as DocumentType)}>
            {DOCUMENT_TYPES.map((type) => (
              <MenuItem key={type} value={type}>{enumLabel("documentType", type)}</MenuItem>
            ))}
          </TextField>
          <TextField label={t("documents.documentTitle")} value={title} onChange={(event) => setTitle(event.target.value)} inputProps={{ maxLength: 200 }} required />
          <TextField
            label={t("documents.date")}
            type="date"
            value={documentDate}
            onChange={(event) => setDocumentDate(event.target.value)}
            InputLabelProps={{ shrink: true }}
            inputProps={{ max: todayIsoDate() }}
          />
          <TextField label={t("documents.tags")} helperText={t("documents.tagsHelp")} value={tags} onChange={(event) => setTags(event.target.value)} />
          {error ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={save.isPending} sx={{ minHeight: 44 }}>{t("documents.cancel")}</Button>
        <Button variant="contained" onClick={() => save.mutate()} disabled={!valid || save.isPending} sx={{ minHeight: 44 }}>
          {save.isPending ? t("documents.saving") : t("documents.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
