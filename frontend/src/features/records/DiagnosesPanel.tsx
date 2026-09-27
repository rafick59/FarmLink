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
  addAnimalDiagnosis,
  getAnimalDiagnoses,
  updateAnimalDiagnosis,
} from "../../api/veterinaryApi";
import { useFormatters } from "../../i18n/format";
import { useAuthStore } from "../../store/authStore";
import {
  DIAGNOSIS_CODES,
  DIAGNOSIS_SEVERITIES,
  type Diagnosis,
  type DiagnosisCode,
  type DiagnosisPayload,
  type DiagnosisSeverity,
} from "../../types/veterinary";
import { canEditMedicalEntry, canRecordDiagnoses } from "../authentication/access";

type Draft = {
  diagnosis: DiagnosisCode;
  severity: DiagnosisSeverity;
  other_label: string;
  notes: string;
};

const emptyDraft: Draft = {
  diagnosis: "MASTITIS",
  severity: "MILD",
  other_label: "",
  notes: "",
};

function toDraft(diagnosis: Diagnosis): Draft {
  return {
    diagnosis: diagnosis.diagnosis as DiagnosisCode,
    severity: diagnosis.severity as DiagnosisSeverity,
    other_label: diagnosis.other_label ?? "",
    notes: diagnosis.notes ?? "",
  };
}

function toPayload(draft: Draft): DiagnosisPayload {
  return {
    diagnosis: draft.diagnosis,
    severity: draft.severity,
    // « Other » is the only code carrying a free label; the server refuses it empty.
    other_label: draft.diagnosis === "OTHER" ? draft.other_label.trim() : null,
    notes: draft.notes.trim() || null,
  };
}

export function DiagnosesPanel({ animalId }: { animalId: string }) {
  const { t } = useTranslation();
  const { formatDateTime, enumLabel } = useFormatters();
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const canRecord = canRecordDiagnoses(user);
  const query = useQuery({
    queryKey: ["animal-diagnoses", animalId],
    queryFn: () => getAnimalDiagnoses(animalId),
  });
  const [editing, setEditing] = useState<Diagnosis | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [open, setOpen] = useState(false);

  const save = useMutation({
    mutationFn: () =>
      editing
        ? updateAnimalDiagnosis(animalId, editing.id, toPayload(draft))
        : addAnimalDiagnosis(animalId, toPayload(draft)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["animal-diagnoses", animalId] });
      setOpen(false);
    },
  });

  const start = (diagnosis: Diagnosis | null) => {
    setEditing(diagnosis);
    setDraft(diagnosis ? toDraft(diagnosis) : emptyDraft);
    save.reset();
    setOpen(true);
  };

  const incomplete = draft.diagnosis === "OTHER" && draft.other_label.trim().length < 2;

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Typography variant="h6">{t("medical.diagnoses")}</Typography>
        {canRecord ? (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => start(null)}>
            {t("medical.addDiagnosis")}
          </Button>
        ) : null}
      </Stack>
      {query.isError ? <Alert severity="error">{t("medical.loadError")}</Alert> : null}
      {query.data?.length === 0 ? (
        <Typography color="text.secondary">{t("medical.diagnosesEmpty")}</Typography>
      ) : null}
      {(query.data ?? []).map((diagnosis) => (
        <Paper key={diagnosis.id} elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            justifyContent="space-between"
            spacing={1.5}
          >
            <Box>
              <Typography fontWeight={700}>
                {diagnosis.other_label ?? enumLabel("diagnosisCode", diagnosis.diagnosis)}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {enumLabel("diagnosisSeverity", diagnosis.severity)} ·{" "}
                {formatDateTime(diagnosis.diagnosed_at)}
              </Typography>
              {diagnosis.notes ? (
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {diagnosis.notes}
                </Typography>
              ) : null}
            </Box>
            <Stack direction="row" spacing={1} alignItems="flex-start" useFlexGap flexWrap="wrap">
              <Chip
                size="small"
                label={diagnosis.verified_by_vet ? t("medical.verified") : t("medical.unverified")}
                color={diagnosis.verified_by_vet ? "success" : "warning"}
                variant={diagnosis.verified_by_vet ? "filled" : "outlined"}
              />
              {canEditMedicalEntry(user, diagnosis.verified_by_vet) ? (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<EditOutlinedIcon />}
                  onClick={() => start(diagnosis)}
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
          {editing ? t("medical.editDiagnosis") : t("medical.addDiagnosis")}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <FormControl fullWidth>
              <InputLabel id="diagnosis-code">{t("medical.diagnosis")}</InputLabel>
              <Select
                labelId="diagnosis-code"
                label={t("medical.diagnosis")}
                value={draft.diagnosis}
                onChange={(event) =>
                  setDraft({ ...draft, diagnosis: event.target.value as DiagnosisCode })
                }
              >
                {DIAGNOSIS_CODES.map((code) => (
                  <MenuItem key={code} value={code}>
                    {enumLabel("diagnosisCode", code)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {draft.diagnosis === "OTHER" ? (
              <TextField
                label={t("medical.otherLabel")}
                value={draft.other_label}
                onChange={(event) => setDraft({ ...draft, other_label: event.target.value })}
                required
                fullWidth
              />
            ) : null}
            <FormControl fullWidth>
              <InputLabel id="diagnosis-severity">{t("medical.severity")}</InputLabel>
              <Select
                labelId="diagnosis-severity"
                label={t("medical.severity")}
                value={draft.severity}
                onChange={(event) =>
                  setDraft({ ...draft, severity: event.target.value as DiagnosisSeverity })
                }
              >
                {DIAGNOSIS_SEVERITIES.map((severity) => (
                  <MenuItem key={severity} value={severity}>
                    {enumLabel("diagnosisSeverity", severity)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label={t("records.notesOptional")}
              value={draft.notes}
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
              multiline
              minRows={2}
              fullWidth
            />
            {save.isError ? <Alert severity="error">{t("medical.saveError")}</Alert> : null}
          </Stack>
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
