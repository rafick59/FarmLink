import AssignmentIcon from "@mui/icons-material/Assignment";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Container,
  FormControl,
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

import { useSearchParams } from "react-router-dom";

import { getAnimals, recordHealth, recordMilk, recordReproduction, recordWeight } from "../api/livestockApi";
import { AnimalRegister } from "../features/animals/AnimalRegister";
import { isReadOnly, isVeterinarianOnly } from "../features/authentication/access";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";

function roleNames(user: ReturnType<typeof useAuthStore.getState>["user"]) {
  return new Set(user?.roles.map((role) => role.name) ?? []);
}

export function RecordsPage() {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const user = useAuthStore((state) => state.user);
  const roles = roleNames(user);
  const canManageHealth = Boolean(user?.is_superuser || roles.has("SYSTEM_ADMIN") || roles.has("FARM_OWNER") || roles.has("VETERINARIAN"));
  // Adding animals: administrator, owner, manager (the server checks it again).
  const canManageAnimals = Boolean(user?.is_superuser || roles.has("SYSTEM_ADMIN") || roles.has("FARM_OWNER") || roles.has("FARM_MANAGER"));
  // Quick entry is for the farm's hands; a veterinarian records acts from the calendar.
  const canEnter = !isReadOnly(user) && !isVeterinarianOnly(user);
  const [params, setParams] = useSearchParams();
  const tab = canEnter && params.get("tab") === "entry" ? "entry" : "animals";
  const animals = useQuery({ queryKey: ["animals"], queryFn: getAnimals });
  const [animalId, setAnimalId] = useState("");
  const [weight, setWeight] = useState("");
  const [milk, setMilk] = useState("");
  const [healthNote, setHealthNote] = useState("");
  const [reproductionEvent, setReproductionEvent] = useState<"MATING" | "INSEMINATION" | "PREGNANCY" | "BIRTH" | "LACTATION">("MATING");
  const [reproductionNote, setReproductionNote] = useState("");
  const now = () => new Date().toISOString();
  const weightMutation = useMutation({ mutationFn: () => recordWeight({ animal_id: animalId, weight_kg: Number(weight), measured_at: now() }), onSuccess: () => setWeight("") });
  const milkMutation = useMutation({ mutationFn: () => recordMilk({ animal_id: animalId, quantity_litres: Number(milk), produced_at: now() }), onSuccess: () => setMilk("") });
  const healthMutation = useMutation({ mutationFn: () => recordHealth({ animal_id: animalId, record_type: "OBSERVATION", details: healthNote, recorded_at: now() }), onSuccess: () => setHealthNote("") });
  const reproductionMutation = useMutation({ mutationFn: () => recordReproduction({ animal_id: animalId, event_type: reproductionEvent, details: reproductionNote || undefined, occurred_at: now() }), onSuccess: () => setReproductionNote("") });
  const error = weightMutation.isError || milkMutation.isError || healthMutation.isError || reproductionMutation.isError;

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box><Stack direction="row" spacing={1} alignItems="center"><AssignmentIcon color="primary" /><Typography variant="h4" component="h1">{t("records.title")}</Typography></Stack><Typography color="text.secondary" sx={{ mt: 1 }}>{t("register.subtitle")}</Typography></Box>
        {canEnter ? (
          <Tabs value={tab} onChange={(_, value: string) => setParams(value === "entry" ? { tab: "entry" } : {}, { replace: true })} variant="fullWidth" sx={{ borderBottom: 1, borderColor: "divider", "& .MuiTab-root": { minHeight: 48, fontWeight: 700 } }}>
            <Tab value="animals" label={t("register.tabAnimals")} />
            <Tab value="entry" label={t("register.tabEntry")} />
          </Tabs>
        ) : null}
        {tab === "animals" ? <AnimalRegister canManage={canManageAnimals} /> : null}
        {tab === "entry" ? <>
        <Typography color="text.secondary">{t("records.subtitle")}</Typography>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <FormControl fullWidth><InputLabel id="record-animal">{t("common.animal")}</InputLabel><Select labelId="record-animal" label={t("common.animal")} value={animalId} onChange={(event) => setAnimalId(event.target.value)}>{(animals.data ?? []).map((animal) => <MenuItem key={animal.id} value={animal.id}>{animal.name ?? animal.ear_tag} ({animal.ear_tag})</MenuItem>)}</Select></FormControl>
        </Paper>
        {error ? <Alert severity="error">{t("records.saveError")}</Alert> : null}
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <Paper component="form" elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider", flex: 1 }} onSubmit={(event) => { event.preventDefault(); weightMutation.mutate(); }}><Stack spacing={1.5}><Typography variant="h6">{t("records.weight")}</Typography><TextField label={t("records.weightKg")} type="number" value={weight} onChange={(event) => setWeight(event.target.value)} inputProps={{ min: 0.1, step: 0.1 }} required /><Button type="submit" variant="contained" disabled={!animalId || !weight || weightMutation.isPending}>{t("records.saveWeight")}</Button></Stack></Paper>
          <Paper component="form" elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider", flex: 1 }} onSubmit={(event) => { event.preventDefault(); milkMutation.mutate(); }}><Stack spacing={1.5}><Typography variant="h6">{t("records.milk")}</Typography><TextField label={t("records.litres")} type="number" value={milk} onChange={(event) => setMilk(event.target.value)} inputProps={{ min: 0.01, step: 0.01 }} required /><Button type="submit" variant="contained" disabled={!animalId || !milk || milkMutation.isPending}>{t("records.saveMilk")}</Button></Stack></Paper>
          {canManageHealth ? <Paper component="form" elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider", flex: 1 }} onSubmit={(event) => { event.preventDefault(); healthMutation.mutate(); }}><Stack spacing={1.5}><Typography variant="h6">{t("records.health")}</Typography><TextField label={t("records.observation")} value={healthNote} onChange={(event) => setHealthNote(event.target.value)} multiline minRows={2} required /><Button type="submit" variant="contained" disabled={!animalId || !healthNote || healthMutation.isPending}>{t("records.saveHealth")}</Button></Stack></Paper> : null}
          {canManageHealth ? <Paper component="form" elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider", flex: 1 }} onSubmit={(event) => { event.preventDefault(); reproductionMutation.mutate(); }}><Stack spacing={1.5}><Typography variant="h6">{t("records.reproduction")}</Typography><FormControl fullWidth><InputLabel id="reproduction-event">{t("records.event")}</InputLabel><Select labelId="reproduction-event" label={t("records.event")} value={reproductionEvent} onChange={(event) => setReproductionEvent(event.target.value as typeof reproductionEvent)}>{["MATING", "INSEMINATION", "PREGNANCY", "BIRTH", "LACTATION"].map((eventType) => <MenuItem key={eventType} value={eventType}>{enumLabel("reproductionEvent", eventType)}</MenuItem>)}</Select></FormControl><TextField label={t("records.notesOptional")} value={reproductionNote} onChange={(event) => setReproductionNote(event.target.value)} multiline minRows={2} /><Button type="submit" variant="contained" disabled={!animalId || reproductionMutation.isPending}>{t("records.saveEvent")}</Button></Stack></Paper> : null}
        </Stack>
        </> : null}
      </Stack>
    </Container>
  );
}
