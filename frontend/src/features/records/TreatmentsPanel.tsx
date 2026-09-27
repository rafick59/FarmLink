import AddIcon from "@mui/icons-material/Add";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  addAnimalTreatment,
  getAnimalTreatments,
  updateAnimalTreatment,
} from "../../api/veterinaryApi";
import { useFormatters } from "../../i18n/format";
import { useAuthStore } from "../../store/authStore";
import {
  TREATMENT_ROUTES,
  type Treatment,
  type TreatmentPayload,
  type TreatmentRoute,
} from "../../types/veterinary";
import { canEditMedicalEntry, canRecordHealthRegisters } from "../authentication/access";

type Draft = {
  product: string;
  route: TreatmentRoute;
  dose: string;
  start_date: string;
  end_date: string;
  milk_withdrawal_days: string;
  meat_withdrawal_days: string;
  notes: string;
};

function emptyDraft(today: string): Draft {
  return {
    product: "",
    route: "ORAL",
    dose: "",
    start_date: today,
    end_date: today,
    milk_withdrawal_days: "0",
    meat_withdrawal_days: "0",
    notes: "",
  };
}

function toDraft(treatment: Treatment): Draft {
  return {
    product: treatment.product,
    route: treatment.route as TreatmentRoute,
    dose: treatment.dose,
    start_date: treatment.start_date,
    end_date: treatment.end_date,
    milk_withdrawal_days: String(treatment.milk_withdrawal_days),
    meat_withdrawal_days: String(treatment.meat_withdrawal_days),
    notes: treatment.notes ?? "",
  };
}

function toPayload(draft: Draft): TreatmentPayload {
  return {
    product: draft.product.trim(),
    route: draft.route,
    dose: draft.dose.trim(),
    start_date: draft.start_date,
    end_date: draft.end_date,
    milk_withdrawal_days: Number(draft.milk_withdrawal_days),
    meat_withdrawal_days: Number(draft.meat_withdrawal_days),
    notes: draft.notes.trim() || null,
  };
}

export function TreatmentsPanel({ animalId }: { animalId: string }) {
  const { t } = useTranslation();
  const { formatDate, enumLabel, todayIsoDate } = useFormatters();
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const canRecord = canRecordHealthRegisters(user);
  const query = useQuery({
    queryKey: ["animal-treatments", animalId],
    queryFn: () => getAnimalTreatments(animalId),
  });
  const [editing, setEditing] = useState<Treatment | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(todayIsoDate()));
  const [open, setOpen] = useState(false);

  const save = useMutation({
    mutationFn: () =>
      editing
        ? updateAnimalTreatment(animalId, editing.id, toPayload(draft))
        : addAnimalTreatment(animalId, toPayload(draft)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["animal-treatments", animalId] });
      setOpen(false);
    },
  });

  const start = (treatment: Treatment | null) => {
    setEditing(treatment);
    setDraft(treatment ? toDraft(treatment) : emptyDraft(todayIsoDate()));
    save.reset();
    setOpen(true);
  };

  const incomplete =
    draft.product.trim().length < 2 || !draft.dose.trim() || draft.end_date < draft.start_date;

  const field = (key: keyof Draft, label: string, type = "text") => (
    <TextField
      label={label}
      type={type}
      value={draft[key]}
      onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
      InputLabelProps={type === "date" ? { shrink: true } : undefined}
      fullWidth
    />
  );

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Typography variant="h6">{t("medical.treatments")}</Typography>
        {canRecord ? (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => start(null)}>
            {t("medical.addTreatment")}
          </Button>
        ) : null}
      </Stack>
      {query.isError ? <Alert severity="error">{t("medical.loadError")}</Alert> : null}
      {query.data?.length === 0 ? (
        <Typography color="text.secondary">{t("medical.treatmentsEmpty")}</Typography>
      ) : null}
      {(query.data ?? []).map((treatment) => (
        <Paper key={treatment.id} elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            justifyContent="space-between"
            spacing={1.5}
          >
            <Box>
              <Typography fontWeight={700}>{treatment.product}</Typography>
              <Typography variant="body2" color="text.secondary">
                {enumLabel("treatmentRoute", treatment.route)} · {treatment.dose} ·{" "}
                {formatDate(treatment.start_date)} → {formatDate(treatment.end_date)}
              </Typography>
              <Typography variant="body2" sx={{ mt: 1 }}>
                {t("medical.milkFreeOn")} {formatDate(treatment.milk_free_on)} ·{" "}
                {t("medical.meatFreeOn")} {formatDate(treatment.meat_free_on)}
              </Typography>
              {treatment.notes ? (
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {treatment.notes}
                </Typography>
              ) : null}
            </Box>
            <Stack direction="row" spacing={1} alignItems="flex-start" useFlexGap flexWrap="wrap">
              <Chip
                size="small"
                label={treatment.verified_by_vet ? t("medical.verified") : t("medical.unverified")}
                color={treatment.verified_by_vet ? "success" : "warning"}
                variant={treatment.verified_by_vet ? "filled" : "outlined"}
              />
              {canEditMedicalEntry(user, treatment.verified_by_vet) ? (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<EditOutlinedIcon />}
                  onClick={() => start(treatment)}
                >
                  {t("common.edit")}
                </Button>
              ) : null}
            </Stack>
          </Stack>
        </Paper>
      ))}

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>
          {editing ? t("medical.editTreatment") : t("medical.addTreatment")}
        </DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0 }}>
            <Grid item xs={12}>
              {field("product", t("medical.product"))}
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth>
                <InputLabel id="treatment-route">{t("medical.route")}</InputLabel>
                <Select
                  labelId="treatment-route"
                  label={t("medical.route")}
                  value={draft.route}
                  onChange={(event) =>
                    setDraft({ ...draft, route: event.target.value as TreatmentRoute })
                  }
                >
                  {TREATMENT_ROUTES.map((route) => (
                    <MenuItem key={route} value={route}>
                      {enumLabel("treatmentRoute", route)}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              {field("dose", t("medical.dose"))}
            </Grid>
            <Grid item xs={12} sm={6}>
              {field("start_date", t("medical.startDate"), "date")}
            </Grid>
            <Grid item xs={12} sm={6}>
              {field("end_date", t("medical.endDate"), "date")}
            </Grid>
            <Grid item xs={12} sm={6}>
              {field("milk_withdrawal_days", t("medical.milkWithdrawal"), "number")}
            </Grid>
            <Grid item xs={12} sm={6}>
              {field("meat_withdrawal_days", t("medical.meatWithdrawal"), "number")}
            </Grid>
            <Grid item xs={12}>
              {field("notes", t("records.notesOptional"))}
            </Grid>
            {save.isError ? (
              <Grid item xs={12}>
                <Alert severity="error">{t("medical.saveError")}</Alert>
              </Grid>
            ) : null}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button variant="text" onClick={() => setOpen(false)}>
            {t("medical.cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={() => save.mutate()}
            disabled={incomplete || save.isPending}
          >
            {t("medical.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
