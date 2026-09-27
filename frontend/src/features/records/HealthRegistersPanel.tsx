import AddIcon from "@mui/icons-material/Add";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { addHealthRecord, getHealthRecords, updateHealthRecord } from "../../api/healthRecordsApi";
import { useFormatters } from "../../i18n/format";
import { useAuthStore } from "../../store/authStore";
import { REGISTERS, type HealthRecord, type RegisterName } from "../../types/healthRecords";
import { canRecordHealthRegisters, isVeterinarian } from "../authentication/access";
import {
  REGISTER_DATE,
  REGISTER_FIELDS,
  cleanPayload,
  registerSummary,
  type FieldSpec,
} from "./registerFields";

type Draft = Record<string, string | boolean>;

function emptyDraft(fields: FieldSpec[]): Draft {
  const draft: Draft = {};
  for (const field of fields) {
    // `clinical` is the usual case for a mastitis record, so it starts checked.
    draft[field.name] = field.type === "boolean" ? field.name === "clinical" : "";
  }
  return draft;
}

function toDraft(fields: FieldSpec[], record: HealthRecord): Draft {
  const source = record as unknown as Record<string, unknown>;
  const draft: Draft = {};
  for (const field of fields) {
    const value = source[field.name];
    if (field.type === "boolean") draft[field.name] = Boolean(value);
    else if (value == null) draft[field.name] = "";
    // A datetime input wants `YYYY-MM-DDTHH:mm`, never the timezone suffix.
    else if (field.type === "datetime") draft[field.name] = String(value).slice(0, 16);
    else draft[field.name] = String(value);
  }
  return draft;
}

export function HealthRegistersPanel({ animalId }: { animalId: string }) {
  const { t } = useTranslation();
  const { formatDate, formatDateTime, enumLabel } = useFormatters();
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const [register, setRegister] = useState<RegisterName>("vaccinations");
  const fields = REGISTER_FIELDS[register];
  const canRecord = canRecordHealthRegisters(user);

  const query = useQuery({
    queryKey: ["animal-register", animalId, register],
    queryFn: () => getHealthRecords(animalId, register),
  });
  const [editing, setEditing] = useState<HealthRecord | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(REGISTER_FIELDS.vaccinations));
  const [open, setOpen] = useState(false);

  const save = useMutation({
    mutationFn: () => {
      const payload = cleanPayload(fields, draft);
      return editing
        ? updateHealthRecord(animalId, register, editing.id, payload)
        : addHealthRecord(animalId, register, payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["animal-register", animalId, register] });
      setOpen(false);
    },
  });

  const start = (record: HealthRecord | null) => {
    setEditing(record);
    setDraft(record ? toDraft(fields, record) : emptyDraft(fields));
    save.reset();
    setOpen(true);
  };

  const missingRequired = fields.some(
    (field) =>
      field.required && field.type !== "boolean" && !String(draft[field.name] ?? "").trim(),
  );

  const dateOf = (record: HealthRecord) => {
    const raw = (record as unknown as Record<string, unknown>)[REGISTER_DATE[register]];
    if (typeof raw !== "string") return "—";
    return register === "clinical-exams" ? formatDateTime(raw) : formatDate(raw);
  };

  /** A veterinarian's entry stays the veterinarian's to change, as on the server. */
  const editable = (record: HealthRecord) =>
    canRecord && (record.recorded_role !== "VETERINARIAN" || isVeterinarian(user));

  return (
    <Stack spacing={2}>
      <Typography variant="h6">{t("medical.registers")}</Typography>
      <Tabs
        value={register}
        onChange={(_, value: RegisterName) => setRegister(value)}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
      >
        {REGISTERS.map((name) => (
          <Tab key={name} value={name} label={enumLabel("register", name)} sx={{ minHeight: 48 }} />
        ))}
      </Tabs>

      <Stack direction="row" justifyContent="flex-end">
        {canRecord ? (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => start(null)}>
            {t("medical.addEntry")}
          </Button>
        ) : null}
      </Stack>

      {query.isError ? <Alert severity="error">{t("medical.loadError")}</Alert> : null}
      {query.data?.length === 0 ? (
        <Typography color="text.secondary">{t("medical.registerEmpty")}</Typography>
      ) : null}
      {(query.data ?? []).map((record) => (
        <Paper key={record.id} elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            justifyContent="space-between"
            spacing={1.5}
          >
            <Box>
              <Typography fontWeight={700}>{registerSummary(register, record)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {dateOf(record)}
              </Typography>
              {record.notes ? (
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {record.notes}
                </Typography>
              ) : null}
            </Box>
            <Stack direction="row" spacing={1} alignItems="flex-start" useFlexGap flexWrap="wrap">
              <Chip
                size="small"
                variant="outlined"
                label={t("medical.recordedBy", {
                  role: enumLabel("role", record.recorded_role),
                })}
              />
              {editable(record) ? (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<EditOutlinedIcon />}
                  onClick={() => start(record)}
                >
                  {t("common.edit")}
                </Button>
              ) : null}
            </Stack>
          </Stack>
        </Paper>
      ))}

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{editing ? t("medical.editEntry") : t("medical.addEntry")}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0 }}>
            {fields.map((field) => (
              <Grid item xs={12} sm={field.name === "notes" ? 12 : 6} key={field.name}>
                {field.type === "boolean" ? (
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={Boolean(draft[field.name])}
                        onChange={(event) =>
                          setDraft({ ...draft, [field.name]: event.target.checked })
                        }
                      />
                    }
                    label={t(`medical.fields.${field.label}`)}
                  />
                ) : field.type === "select" ? (
                  <FormControl fullWidth required={field.required}>
                    <InputLabel id={`field-${field.name}`}>
                      {t(`medical.fields.${field.label}`)}
                    </InputLabel>
                    <Select
                      labelId={`field-${field.name}`}
                      label={t(`medical.fields.${field.label}`)}
                      value={String(draft[field.name] ?? "")}
                      onChange={(event) =>
                        setDraft({ ...draft, [field.name]: event.target.value })
                      }
                    >
                      {(field.options ?? []).map((option) => (
                        <MenuItem key={option} value={option}>
                          {field.group ? enumLabel(field.group, option) : option}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                ) : (
                  <TextField
                    label={t(`medical.fields.${field.label}`)}
                    type={
                      field.type === "datetime"
                        ? "datetime-local"
                        : field.type === "date"
                          ? "date"
                          : field.type
                    }
                    value={String(draft[field.name] ?? "")}
                    onChange={(event) => setDraft({ ...draft, [field.name]: event.target.value })}
                    required={field.required}
                    fullWidth
                    multiline={field.name === "notes"}
                    minRows={field.name === "notes" ? 2 : undefined}
                    InputLabelProps={
                      field.type === "date" || field.type === "datetime"
                        ? { shrink: true }
                        : undefined
                    }
                    inputProps={{ step: field.step, min: field.min, max: field.max }}
                  />
                )}
              </Grid>
            ))}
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
            disabled={missingRequired || save.isPending}
          >
            {t("medical.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
