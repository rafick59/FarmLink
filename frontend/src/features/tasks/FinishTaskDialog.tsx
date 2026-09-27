import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { finishTask, reopenTask, uploadTaskPhoto, type FarmTask } from "../../api/tasksApi";
import { MAX_UPLOAD_BYTES } from "../documents/documentHelpers";
import { useApiErrorText } from "./taskHelpers";

type FinishTaskDialogProps = {
  /** "done": the assignee finishes it (comment + photo); "reopen": the giver sends it back. */
  mode: "done" | "reopen";
  task: FarmTask | null;
  onClose: () => void;
};

export function FinishTaskDialog({ mode, task, onClose }: FinishTaskDialogProps) {
  const { t } = useTranslation();
  const errorText = useApiErrorText();
  const queryClient = useQueryClient();
  const [comment, setComment] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [tooLarge, setTooLarge] = useState(false);

  useEffect(() => {
    setComment("");
    setPhoto(null);
    setTooLarge(false);
  }, [task]);

  const submit = useMutation({
    mutationFn: async () => {
      if (!task) return;
      if (mode === "reopen") {
        await reopenTask(task.id, comment.trim());
        return;
      }
      const document = photo ? await uploadTaskPhoto(task.farm_id, photo, task.title) : null;
      await finishTask(task.id, comment.trim(), document?.id);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["calendar"] });
      onClose();
    },
  });

  return (
    <Dialog open={Boolean(task)} onClose={submit.isPending ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{mode === "done" ? t("tasks.finishTitle") : t("tasks.reopenTitle")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography fontWeight={700}>{task?.title}</Typography>
          <TextField
            label={mode === "done" ? t("tasks.fields.comment") : t("tasks.fields.reopenReason")}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            multiline
            minRows={2}
            inputProps={{ maxLength: 4000 }}
            autoFocus
          />
          {mode === "done" ? (
            <Stack spacing={1}>
              <Button component="label" variant="outlined" startIcon={<PhotoCameraOutlinedIcon />} sx={{ alignSelf: "flex-start", minHeight: 44 }}>
                {photo ? t("tasks.changePhoto") : t("tasks.addPhoto")}
                <input
                  hidden
                  type="file"
                  accept="image/jpeg,image/png"
                  capture="environment"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    const large = Boolean(file && file.size > MAX_UPLOAD_BYTES);
                    setTooLarge(large);
                    setPhoto(large ? null : file);
                  }}
                />
              </Button>
              {photo ? <Typography variant="body2" color="text.secondary">{photo.name}</Typography> : null}
              {tooLarge ? <Alert severity="warning">{t("tasks.photoTooLarge")}</Alert> : null}
            </Stack>
          ) : null}
          {submit.isError ? <Alert severity="error">{errorText(submit.error)}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={submit.isPending}>{t("tasks.cancel")}</Button>
        <Button variant="contained" onClick={() => submit.mutate()} disabled={submit.isPending}>
          {mode === "done" ? t("tasks.markDone") : t("tasks.reopen")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
