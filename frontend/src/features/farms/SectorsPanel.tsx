import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { createSector, deleteSector, getSectors, updateSector, type Sector } from "../../api/sectorsApi";
import { ConfirmDialog } from "../../components/ConfirmDialog";

/** Why a sector action failed, in words the owner understands. */
function useSectorError() {
  const { t } = useTranslation();
  return (error: unknown): string => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const detail = String(error.response?.data?.detail ?? "");
      if (status === 409 && /zone/i.test(detail)) return t("sectors.errors.hasZones", { count: Number(detail.match(/\d+/)?.[0] ?? 1) });
      if (status === 409 && /camera/i.test(detail)) return t("sectors.errors.hasCameras", { count: Number(detail.match(/\d+/)?.[0] ?? 1) });
      if (status === 409) return t("sectors.errors.duplicate");
      if (status === 503) return t("sectors.errors.cameraServiceDown");
      if (status === 403) return t("sectors.errors.forbidden");
      if (!error.response) return t("sectors.errors.network");
    }
    return t("sectors.errors.generic");
  };
}

function SectorDialog({ farmId, sector, open, onClose }: { farmId: string; sector: Sector | null; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useSectorError();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  useEffect(() => {
    if (!open) return;
    setName(sector?.name ?? "");
    setDescription(sector?.description ?? "");
  }, [open, sector]);
  const save = useMutation({
    mutationFn: () => {
      const payload = { name: name.trim(), description: description.trim() || null };
      return sector ? updateSector(sector.id, payload) : createSector(farmId, payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sectors", farmId] });
      onClose();
    },
  });
  return (
    <Dialog open={open} onClose={save.isPending ? undefined : onClose} fullWidth maxWidth="xs">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim().length >= 2) save.mutate();
        }}
      >
        <DialogTitle>{sector ? t("sectors.editTitle") : t("sectors.newTitle")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label={t("sectors.name")} value={name} onChange={(event) => setName(event.target.value)} required autoFocus inputProps={{ maxLength: 120 }} helperText={t("sectors.nameHelp")} />
            <TextField label={t("sectors.description")} value={description} onChange={(event) => setDescription(event.target.value)} multiline minRows={2} inputProps={{ maxLength: 2000 }} />
            {save.isError ? <Alert severity="error">{errorText(save.error)}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} disabled={save.isPending}>{t("sectors.cancel")}</Button>
          <Button type="submit" variant="contained" disabled={name.trim().length < 2 || save.isPending} sx={{ minHeight: 44 }}>
            {t("sectors.save")}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/** The farm's sectors (where the cameras are placed): the owner manages them, everyone sees them. */
export function SectorsPanel({ farmId, canEdit }: { farmId: string; canEdit: boolean }) {
  const { t } = useTranslation();
  const errorText = useSectorError();
  const queryClient = useQueryClient();
  const sectors = useQuery({ queryKey: ["sectors", farmId], queryFn: () => getSectors(farmId) });
  const [editing, setEditing] = useState<Sector | null | undefined>(undefined); // undefined = closed
  const [removing, setRemoving] = useState<Sector | null>(null);
  const remove = useMutation({
    mutationFn: (sector: Sector) => deleteSector(sector.id),
    onSuccess: () => {
      setRemoving(null);
      void queryClient.invalidateQueries({ queryKey: ["sectors", farmId] });
    },
    // The reason (cameras still inside, service not answering) shows in the panel.
    onError: () => setRemoving(null),
  });

  return (
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
      <Stack spacing={1.5}>
        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1}>
          <Typography color="text.secondary">{t("sectors.help")}</Typography>
          {canEdit ? (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)} sx={{ minHeight: 44, flexShrink: 0 }}>
              {t("sectors.add")}
            </Button>
          ) : null}
        </Stack>
        {sectors.isPending ? <CircularProgress size={24} /> : null}
        {sectors.isError ? <Alert severity="error">{t("sectors.loadError")}</Alert> : null}
        {sectors.data?.length === 0 ? <Typography color="text.secondary">{t("sectors.empty")}</Typography> : null}
        {remove.isError ? <Alert severity="error" onClose={() => remove.reset()}>{errorText(remove.error)}</Alert> : null}
        {(sectors.data ?? []).map((sector) => (
          <Stack key={sector.id} direction="row" alignItems="center" spacing={1} sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography fontWeight={700} sx={{ overflowWrap: "anywhere" }}>{sector.name}</Typography>
              {sector.description ? <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{sector.description}</Typography> : null}
            </Box>
            {canEdit ? (
              <>
                <IconButton aria-label={t("sectors.editOne", { name: sector.name })} onClick={() => setEditing(sector)} sx={{ width: 44, height: 44 }}>
                  <EditOutlinedIcon />
                </IconButton>
                <IconButton aria-label={t("sectors.deleteOne", { name: sector.name })} color="error" onClick={() => setRemoving(sector)} sx={{ width: 44, height: 44 }}>
                  <DeleteOutlineIcon />
                </IconButton>
              </>
            ) : null}
          </Stack>
        ))}
      </Stack>
      <SectorDialog farmId={farmId} sector={editing ?? null} open={editing !== undefined} onClose={() => setEditing(undefined)} />
      <ConfirmDialog
        open={Boolean(removing)}
        title={t("sectors.deleteTitle")}
        message={t("sectors.deleteMessage", { name: removing?.name ?? "" })}
        confirmLabel={t("sectors.delete")}
        cancelLabel={t("sectors.cancel")}
        destructive
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => setRemoving(null)}
      />
    </Paper>
  );
}
