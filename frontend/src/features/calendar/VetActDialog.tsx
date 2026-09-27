import AttachFileIcon from "@mui/icons-material/AttachFile";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import {
  Alert,
  Autocomplete,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { uploadAnimalDocument, uploadFarmDocument } from "../../api/documentsApi";
import { getAnimals } from "../../api/livestockApi";
import {
  DIAGNOSIS_CODES,
  ROUTES,
  SCREENING_RESULTS,
  SEVERITIES,
  closeVisit,
  createDeworming,
  createDiagnosis,
  createScreening,
  createTreatment,
  createVaccination,
  createVisit,
  type VetActType,
} from "../../api/vetActsApi";
import { useFormatters } from "../../i18n/format";
import type { DocumentUpload } from "../../types/documents";
import { LEFT_HERD_STATUSES } from "../animals/herdStatus";
import { ACCEPTED_FILES, MAX_UPLOAD_BYTES } from "../documents/documentHelpers";
import {
  DOCUMENT_LINK,
  DOCUMENT_TYPE,
  EMPTY_FIELDS,
  actPayload,
  actSubject,
  missingField,
  momentOf,
  needsAnimals,
  typesForDay,
  type ActFields,
} from "./vetActModel";

type VetActDialogProps = {
  open: boolean;
  farmId: string;
  day: string;
  onClose: () => void;
  /** Called after at least one act was recorded. */
  onSaved: (day: string) => void;
};

type Outcome = { label: string; ok: boolean; documents: number; failedDocuments: number };

const CREATE: Record<Exclude<VetActType, "VISIT">, (animalId: string, body: object) => Promise<{ id: string }>> = {
  VACCINATION: createVaccination,
  DEWORMING: createDeworming,
  TREATMENT: createTreatment,
  DIAGNOSIS: createDiagnosis,
  SCREENING: createScreening,
};

/** The veterinarian records an act (one or several animals) with its photos or files. */
export function VetActDialog({ open, farmId, day: initialDay, onClose, onSaved }: VetActDialogProps) {
  const { t } = useTranslation();
  // Keys built from the act's values (diagnosis code, field name…).
  const tx = t as unknown as (key: string) => string;
  const { todayIsoDate } = useFormatters();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("sm"));
  const queryClient = useQueryClient();
  const today = todayIsoDate();
  const [day, setDay] = useState(initialDay);
  const [type, setType] = useState<VetActType>("VACCINATION");
  const [fields, setFields] = useState<ActFields>(EMPTY_FIELDS);
  const [animalIds, setAnimalIds] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [fileProblem, setFileProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);

  useEffect(() => {
    if (!open) return;
    const start = initialDay;
    setDay(start);
    setType(start > today ? "VISIT" : "VACCINATION");
    setFields({ ...EMPTY_FIELDS, end_date: start });
    setAnimalIds([]);
    setFiles([]);
    setFileProblem("");
    setOutcomes([]);
  }, [open, initialDay, today]);

  const allowed = typesForDay(day, today);
  useEffect(() => {
    if (!allowed.includes(type)) setType(allowed[0]);
  }, [allowed, type]);

  const animals = useQuery({ queryKey: ["animals"], queryFn: getAnimals, enabled: open });
  const herd = (animals.data ?? []).filter((animal) => animal.farm_id === farmId && !LEFT_HERD_STATUSES.includes(animal.status));
  const label = (id: string) => {
    const animal = herd.find((item) => item.id === id);
    return animal ? [animal.ear_tag, animal.name].filter(Boolean).join(" · ") : id;
  };
  const set = (key: string) => (event: { target: { value: string } }) => setFields((current) => ({ ...current, [key]: event.target.value }));
  const missing = missingField(type, fields, animalIds.length, day);

  const addFiles = (list: FileList | null) => {
    const chosen = [...(list ?? [])];
    const tooBig = chosen.filter((file) => file.size > MAX_UPLOAD_BYTES);
    setFileProblem(tooBig.length ? t("vetAct.fileTooLarge", { names: tooBig.map((file) => file.name).join(", ") }) : "");
    setFiles((current) => [...current, ...chosen.filter((file) => file.size <= MAX_UPLOAD_BYTES)]);
  };

  const subject = type === "DIAGNOSIS" && fields.diagnosis !== "OTHER" ? tx(`calendar.diagnosis.${fields.diagnosis}`) : actSubject(type, fields);
  const documentDetails = (actId: string): DocumentUpload => ({
    doc_type: DOCUMENT_TYPE[type],
    title: `${t(`calendar.types.${type}`)} — ${subject}`.slice(0, 200),
    document_date: day <= today ? day : today,
    [DOCUMENT_LINK[type]]: actId,
  });

  const attach = async (upload: (file: File) => Promise<unknown>) => {
    let sent = 0;
    for (const file of files) {
      try {
        await upload(file);
        sent += 1;
      } catch {
        // Counted below: the act is saved, only this file failed.
      }
    }
    return { documents: sent, failedDocuments: files.length - sent };
  };

  const save = async () => {
    setSaving(true);
    const results: Outcome[] = [];
    if (type === "VISIT") {
      try {
        const visit = await createVisit(farmId, actPayload(type, fields, day, today, animalIds));
        if (day <= today) await closeVisit(farmId, visit.id, momentOf(day, today));
        const sent = await attach((file) => uploadFarmDocument(farmId, file, documentDetails(visit.id)));
        results.push({ label: subject, ok: true, ...sent });
      } catch {
        results.push({ label: subject, ok: false, documents: 0, failedDocuments: 0 });
      }
    } else {
      for (const animalId of animalIds) {
        try {
          const act = await CREATE[type](animalId, actPayload(type, fields, day, today));
          const sent = await attach((file) => uploadAnimalDocument(animalId, file, documentDetails(act.id)));
          results.push({ label: label(animalId), ok: true, ...sent });
        } catch {
          results.push({ label: label(animalId), ok: false, documents: 0, failedDocuments: 0 });
        }
      }
    }
    setSaving(false);
    void queryClient.invalidateQueries({ queryKey: ["calendar"] });
    void queryClient.invalidateQueries({ queryKey: ["animal-documents"] });
    const allGood = results.every((result) => result.ok && result.failedDocuments === 0);
    if (results.some((result) => result.ok)) onSaved(day);
    if (allGood) onClose();
    else setOutcomes(results);
  };

  const field = (key: string, extra: Partial<Parameters<typeof TextField>[0]> = {}) => (
    <TextField label={tx(`vetAct.fields.${key}`)} value={fields[key]} onChange={set(key)} fullWidth {...extra} />
  );
  const date = (key: string, min?: string) => field(key, { type: "date", InputLabelProps: { shrink: true }, inputProps: { min } });

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm" fullScreen={phone}>
      <DialogTitle>{t("vetAct.title")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            type="date"
            label={t("vetAct.fields.day")}
            value={day}
            onChange={(event) => event.target.value && setDay(event.target.value)}
            InputLabelProps={{ shrink: true }}
            helperText={day > today ? t("vetAct.futureOnlyVisit") : " "}
          />
          <ToggleButtonGroup
            exclusive
            value={type}
            onChange={(_, value: VetActType | null) => value && setType(value)}
            aria-label={t("vetAct.typeLabel")}
            sx={{ flexWrap: "wrap", gap: 0.5, "& .MuiToggleButton-root": { borderRadius: 2, border: 1, borderColor: "divider" } }}
          >
            {allowed.map((value) => (
              <ToggleButton key={value} value={value} sx={{ minHeight: 44, px: 1.5 }}>{t(`calendar.types.${value}`)}</ToggleButton>
            ))}
          </ToggleButtonGroup>

          <Autocomplete
            multiple
            options={herd.map((animal) => animal.id)}
            value={animalIds}
            onChange={(_, value) => setAnimalIds(value)}
            getOptionLabel={label}
            loading={animals.isPending}
            noOptionsText={t("vetAct.noAnimals")}
            renderInput={(params) => (
              <TextField {...params} label={needsAnimals(type) ? t("vetAct.fields.animals") : t("vetAct.fields.animalsSeen")} placeholder={t("vetAct.searchAnimal")} />
            )}
          />

          {type === "VACCINATION" ? (
            <>
              {field("vaccine", { required: true })}
              {field("disease")}
              <Stack direction="row" spacing={2}>{field("dose")}{field("batch_number")}</Stack>
              {date("booster_due_on", day)}
            </>
          ) : null}
          {type === "DEWORMING" ? (
            <>
              {field("product", { required: true })}
              {field("dose")}
              {date("next_due_on", day)}
            </>
          ) : null}
          {type === "TREATMENT" ? (
            <>
              {field("product", { required: true })}
              <Stack direction="row" spacing={2}>
                {field("route", {
                  select: true,
                  children: ROUTES.map((value) => <MenuItem key={value} value={value}>{t(`vetAct.routes.${value}`)}</MenuItem>),
                })}
                {field("dose", { required: true })}
              </Stack>
              {date("end_date", day)}
              <Stack direction="row" spacing={2}>
                {field("milk_withdrawal_days", { type: "number", inputProps: { min: 0, max: 365 } })}
                {field("meat_withdrawal_days", { type: "number", inputProps: { min: 0, max: 730 } })}
              </Stack>
            </>
          ) : null}
          {type === "DIAGNOSIS" ? (
            <>
              {field("diagnosis", {
                select: true,
                children: DIAGNOSIS_CODES.map((value) => <MenuItem key={value} value={value}>{t(`calendar.diagnosis.${value}`)}</MenuItem>),
              })}
              {fields.diagnosis === "OTHER" ? field("other_label", { required: true }) : null}
              {field("severity", {
                select: true,
                children: SEVERITIES.map((value) => <MenuItem key={value} value={value}>{t(`vetAct.severity.${value}`)}</MenuItem>),
              })}
            </>
          ) : null}
          {type === "SCREENING" ? (
            <>
              {field("disease", { required: true })}
              <Stack direction="row" spacing={2}>
                {field("sample_type")}
                {field("result", {
                  select: true,
                  children: SCREENING_RESULTS.map((value) => <MenuItem key={value} value={value}>{t(`vetAct.results.${value}`)}</MenuItem>),
                })}
              </Stack>
              {field("laboratory")}
            </>
          ) : null}
          {type === "VISIT" ? field("reason", { required: true }) : null}
          {field("notes", { multiline: true, minRows: 2 })}

          <Stack spacing={1}>
            <Typography fontWeight={700}>{t("vetAct.documents")}</Typography>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              <Button component="label" variant="outlined" startIcon={<PhotoCameraOutlinedIcon />} sx={{ minHeight: 44 }}>
                {t("vetAct.takePhoto")}
                <input hidden type="file" accept="image/jpeg,image/png" capture="environment" onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
              </Button>
              <Button component="label" variant="outlined" startIcon={<AttachFileIcon />} sx={{ minHeight: 44 }}>
                {t("vetAct.chooseFiles")}
                <input hidden type="file" multiple accept={ACCEPTED_FILES} onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
              </Button>
            </Stack>
            {files.length ? (
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {files.map((file, index) => (
                  <Chip key={`${file.name}-${index}`} label={file.name} onDelete={() => setFiles((current) => current.filter((_, position) => position !== index))} sx={{ maxWidth: "100%" }} />
                ))}
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">{t("vetAct.documentsHelp")}</Typography>
            )}
            {fileProblem ? <Alert severity="warning">{fileProblem}</Alert> : null}
          </Stack>

          {outcomes.length ? (
            <Alert severity={outcomes.every((item) => item.ok) ? "warning" : "error"}>
              <Stack spacing={0.5}>
                <Typography fontWeight={700}>{t("vetAct.partial")}</Typography>
                {outcomes.map((item) => (
                  <Stack key={item.label} direction="row" spacing={1} alignItems="center">
                    {item.ok ? <CheckCircleOutlineIcon fontSize="small" color="success" /> : <ErrorOutlineIcon fontSize="small" color="error" />}
                    <Typography variant="body2">
                      {item.label} — {item.ok ? t("vetAct.savedWith", { count: item.documents }) : t("vetAct.notSaved")}
                      {item.failedDocuments ? ` · ${t("vetAct.documentsFailed", { count: item.failedDocuments })}` : ""}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </Alert>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, flexWrap: "wrap", gap: 1 }}>
        {missing && !saving ? <Typography variant="body2" color="text.secondary" sx={{ flexGrow: 1 }}>{tx(missing)}</Typography> : null}
        <Button onClick={onClose} disabled={saving}>{outcomes.length ? t("vetAct.close") : t("vetAct.cancel")}</Button>
        {outcomes.length ? null : (
          <Button variant="contained" onClick={() => void save()} disabled={Boolean(missing) || saving} startIcon={saving ? <CircularProgress size={18} /> : undefined} sx={{ minHeight: 44 }}>
            {t("vetAct.save")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
