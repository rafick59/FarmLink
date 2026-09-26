import DeleteForeverOutlinedIcon from "@mui/icons-material/DeleteForeverOutlined";
import LoginIcon from "@mui/icons-material/Login";
import LogoutIcon from "@mui/icons-material/Logout";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { addAnimalMovement, deleteAnimal, getAnimalMovements, type MovementType } from "../../api/livestockApi";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useFormatters } from "../../i18n/format";
import type { Animal } from "../../types/livestock";
import { LEFT_HERD_STATUSES } from "./herdStatus";

const EXITS: MovementType[] = ["SALE", "CULL", "DEATH"];

type Props = {
  animal: Animal;
  canRecordMovements: boolean;
  canDelete: boolean;
};

/** Herd movements (sale, culling, death, return) and, for a mistaken entry only, deletion. */
export function AnimalHerdStatus({ animal, canRecordMovements, canDelete }: Props) {
  const { t } = useTranslation();
  const { enumLabel, formatDate, todayIsoDate } = useFormatters();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const hasLeft = LEFT_HERD_STATUSES.includes(animal.status);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [movementType, setMovementType] = useState<MovementType>(hasLeft ? "ENTRY" : "SALE");
  const [occurredOn, setOccurredOn] = useState(todayIsoDate());
  const [cause, setCause] = useState("");
  const [counterparty, setCounterparty] = useState("");

  const movements = useQuery({
    queryKey: ["animal-movements", animal.id],
    queryFn: () => getAnimalMovements(animal.id),
  });
  const record = useMutation({
    mutationFn: () =>
      addAnimalMovement(animal.id, {
        movement_type: movementType,
        occurred_on: occurredOn,
        cause: cause.trim() || undefined,
        counterparty: counterparty.trim() || undefined,
      }),
    onSuccess: async () => {
      setDialogOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["animal-movements", animal.id] }),
        queryClient.invalidateQueries({ queryKey: ["animal", animal.id] }),
        queryClient.invalidateQueries({ queryKey: ["animals"] }),
      ]);
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteAnimal(animal.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["animals"] });
      navigate("/animals", { replace: true });
    },
    onError: () => setConfirmDelete(false),
  });
  const deleteRefused = axios.isAxiosError(remove.error) && remove.error.response?.status === 409;

  const openDialog = () => {
    setMovementType(hasLeft ? "ENTRY" : "SALE");
    setOccurredOn(todayIsoDate());
    setCause("");
    setCounterparty("");
    record.reset();
    setDialogOpen(true);
  };
  const valid =
    Boolean(occurredOn) &&
    occurredOn <= todayIsoDate() &&
    (movementType !== "DEATH" || cause.trim().length > 0);

  return (
    <Paper elevation={0} component="section" aria-labelledby="herd-status-title" sx={{ p: { xs: 2, sm: 2.5 }, border: 1, borderColor: "divider" }}>
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1.5}>
          <Stack direction="row" spacing={1} alignItems="center">
            <SwapHorizIcon color="primary" />
            <Typography id="herd-status-title" variant="h5">{t("movements.title")}</Typography>
          </Stack>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            {canRecordMovements ? (
              <Button variant={hasLeft ? "contained" : "outlined"} startIcon={hasLeft ? <LoginIcon /> : <LogoutIcon />} onClick={openDialog} sx={{ minHeight: 44 }}>
                {hasLeft ? t("movements.returnButton") : t("movements.exitButton")}
              </Button>
            ) : null}
            {canDelete ? (
              <Button color="error" variant="text" startIcon={<DeleteForeverOutlinedIcon />} onClick={() => setConfirmDelete(true)} sx={{ minHeight: 44 }}>
                {t("movements.deleteButton")}
              </Button>
            ) : null}
          </Stack>
        </Stack>
        {hasLeft ? <Alert severity="info">{t("movements.leftHerd", { status: enumLabel("animalStatus", animal.status) })}</Alert> : null}
        {remove.isError ? <Alert severity="warning">{deleteRefused ? t("movements.deleteRefused") : t("movements.deleteError")}</Alert> : null}
        {movements.isError ? <Alert severity="error">{t("movements.loadError")}</Alert> : null}
        {movements.data?.length === 0 ? <Typography color="text.secondary">{t("movements.none")}</Typography> : null}
        {(movements.data ?? []).map((movement) => (
          <Stack key={movement.id} direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={0.5} sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
            <Typography fontWeight={700}>{enumLabel("movementType", movement.movement_type)}</Typography>
            <Typography color="text.secondary">
              {formatDate(movement.occurred_on)}
              {movement.cause ? ` · ${movement.cause}` : ""}
              {movement.counterparty ? ` · ${movement.counterparty}` : ""}
            </Typography>
          </Stack>
        ))}
      </Stack>

      <Dialog open={dialogOpen} onClose={record.isPending ? undefined : () => setDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{hasLeft ? t("movements.returnTitle") : t("movements.exitTitle")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {hasLeft ? null : (
              <TextField select label={t("movements.type")} value={movementType} onChange={(event) => setMovementType(event.target.value as MovementType)}>
                {EXITS.map((type) => <MenuItem key={type} value={type}>{enumLabel("movementType", type)}</MenuItem>)}
              </TextField>
            )}
            <TextField label={t("movements.date")} type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: todayIsoDate() }} />
            {movementType === "ENTRY" ? null : (
              <TextField
                label={movementType === "DEATH" ? t("movements.causeRequired") : t("movements.cause")}
                value={cause}
                onChange={(event) => setCause(event.target.value)}
                required={movementType === "DEATH"}
              />
            )}
            {movementType === "SALE" || movementType === "ENTRY" ? (
              <TextField label={movementType === "SALE" ? t("movements.buyer") : t("movements.seller")} value={counterparty} onChange={(event) => setCounterparty(event.target.value)} />
            ) : null}
            {record.isError ? <Alert severity="error">{t("movements.saveError")}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)} disabled={record.isPending} sx={{ minHeight: 44 }}>{t("documents.cancel")}</Button>
          <Button variant="contained" onClick={() => record.mutate()} disabled={!valid || record.isPending} sx={{ minHeight: 44 }}>
            {t("movements.save")}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        title={t("movements.deleteTitle")}
        message={t("movements.deleteText", { name: animal.name ?? animal.ear_tag })}
        confirmLabel={t("movements.deleteConfirm")}
        cancelLabel={t("documents.cancel")}
        destructive
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </Paper>
  );
}
