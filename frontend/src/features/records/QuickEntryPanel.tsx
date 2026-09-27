import { useMutation } from "@tanstack/react-query";
import {
  Alert,
  Button,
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
  recordHealth,
  recordMilk,
  recordReproduction,
  recordWeight,
} from "../../api/livestockApi";
import { useFormatters } from "../../i18n/format";
import { useAuthStore } from "../../store/authStore";
import { canRecordDiagnoses } from "../authentication/access";

type ReproductionEvent = "MATING" | "INSEMINATION" | "PREGNANCY" | "BIRTH" | "LACTATION";
const REPRODUCTION_EVENTS: ReproductionEvent[] = [
  "MATING",
  "INSEMINATION",
  "PREGNANCY",
  "BIRTH",
  "LACTATION",
];

function Card({ title, onSubmit, children }: {
  title: string;
  onSubmit: () => void;
  children: React.ReactNode;
}) {
  return (
    <Paper
      component="form"
      elevation={0}
      sx={{ p: 2.5, border: 1, borderColor: "divider", flex: 1 }}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Stack spacing={1.5}>
        <Typography variant="h6">{title}</Typography>
        {children}
      </Stack>
    </Paper>
  );
}

/** Day-to-day entries for the animal that is open: weight, milk, observation, reproduction. */
export function QuickEntryPanel({ animalId }: { animalId: string }) {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const user = useAuthStore((state) => state.user);
  const canManageHealth = canRecordDiagnoses(user);
  const [weight, setWeight] = useState("");
  const [milk, setMilk] = useState("");
  const [healthNote, setHealthNote] = useState("");
  const [reproductionEvent, setReproductionEvent] = useState<ReproductionEvent>("MATING");
  const [reproductionNote, setReproductionNote] = useState("");
  const now = () => new Date().toISOString();

  const weightMutation = useMutation({
    mutationFn: () =>
      recordWeight({ animal_id: animalId, weight_kg: Number(weight), measured_at: now() }),
    onSuccess: () => setWeight(""),
  });
  const milkMutation = useMutation({
    mutationFn: () =>
      recordMilk({ animal_id: animalId, quantity_litres: Number(milk), produced_at: now() }),
    onSuccess: () => setMilk(""),
  });
  const healthMutation = useMutation({
    mutationFn: () =>
      recordHealth({
        animal_id: animalId,
        record_type: "OBSERVATION",
        details: healthNote,
        recorded_at: now(),
      }),
    onSuccess: () => setHealthNote(""),
  });
  const reproductionMutation = useMutation({
    mutationFn: () =>
      recordReproduction({
        animal_id: animalId,
        event_type: reproductionEvent,
        details: reproductionNote || undefined,
        occurred_at: now(),
      }),
    onSuccess: () => setReproductionNote(""),
  });

  const failed =
    weightMutation.isError ||
    milkMutation.isError ||
    healthMutation.isError ||
    reproductionMutation.isError;

  return (
    <Stack spacing={2}>
      {failed ? <Alert severity="error">{t("records.saveError")}</Alert> : null}
      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        <Card title={t("records.weight")} onSubmit={() => weightMutation.mutate()}>
          <TextField
            label={t("records.weightKg")}
            type="number"
            value={weight}
            onChange={(event) => setWeight(event.target.value)}
            inputProps={{ min: 0.1, step: 0.1 }}
            required
          />
          <Button type="submit" variant="contained" disabled={!weight || weightMutation.isPending}>
            {t("records.saveWeight")}
          </Button>
        </Card>
        <Card title={t("records.milk")} onSubmit={() => milkMutation.mutate()}>
          <TextField
            label={t("records.litres")}
            type="number"
            value={milk}
            onChange={(event) => setMilk(event.target.value)}
            inputProps={{ min: 0.01, step: 0.01 }}
            required
          />
          <Button type="submit" variant="contained" disabled={!milk || milkMutation.isPending}>
            {t("records.saveMilk")}
          </Button>
        </Card>
      </Stack>
      {canManageHealth ? (
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <Card title={t("records.health")} onSubmit={() => healthMutation.mutate()}>
            <TextField
              label={t("records.observation")}
              value={healthNote}
              onChange={(event) => setHealthNote(event.target.value)}
              multiline
              minRows={2}
              required
            />
            <Button
              type="submit"
              variant="contained"
              disabled={!healthNote || healthMutation.isPending}
            >
              {t("records.saveHealth")}
            </Button>
          </Card>
          <Card title={t("records.reproduction")} onSubmit={() => reproductionMutation.mutate()}>
            <FormControl fullWidth>
              <InputLabel id="reproduction-event">{t("records.event")}</InputLabel>
              <Select
                labelId="reproduction-event"
                label={t("records.event")}
                value={reproductionEvent}
                onChange={(event) =>
                  setReproductionEvent(event.target.value as ReproductionEvent)
                }
              >
                {REPRODUCTION_EVENTS.map((eventType) => (
                  <MenuItem key={eventType} value={eventType}>
                    {enumLabel("reproductionEvent", eventType)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label={t("records.notesOptional")}
              value={reproductionNote}
              onChange={(event) => setReproductionNote(event.target.value)}
              multiline
              minRows={2}
            />
            <Button type="submit" variant="contained" disabled={reproductionMutation.isPending}>
              {t("records.saveEvent")}
            </Button>
          </Card>
        </Stack>
      ) : null}
    </Stack>
  );
}
