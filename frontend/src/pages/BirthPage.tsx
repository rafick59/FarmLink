import ChildFriendlyIcon from "@mui/icons-material/ChildFriendly";
import {
  Alert,
  Box,
  Button,
  Container,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import { createBirth, getAnimals, getAnimalsWithAncestors } from "../api/livestockApi";
import { BackIcon } from "../components/BackIcon";
import { BreedField } from "../features/animals/BreedField";
import { suggestedBreed } from "../features/animals/breeds";
import { ParentPicker } from "../features/animals/ParentPicker";
import { parentDraftComplete, parentPayload, unknownParent, type ParentDraft } from "../features/animals/parentDraft";
import { translateApiError } from "../i18n/backendText";
import { useFormatters } from "../i18n/format";
import type { Sex } from "../types/livestock";

/** Naissance à la ferme : la mère est obligatoire, le collier est facultatif. */
export function BirthPage() {
  const { t } = useTranslation();
  const { enumLabel, breedLabel, todayIsoDate } = useFormatters();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const herd = useQuery({ queryKey: ["animals"], queryFn: getAnimals });
  const known = useQuery({ queryKey: ["animals", "with-ancestors"], queryFn: getAnimalsWithAncestors });
  const [motherId, setMotherId] = useState(searchParams.get("mother") ?? "");
  const [father, setFather] = useState<ParentDraft>(unknownParent);
  const [earTag, setEarTag] = useState("");
  const [name, setName] = useState("");
  const [sex, setSex] = useState<Sex | "">("");
  const [chosenBreed, setChosenBreed] = useState<string | null>(null);
  const [birthDate, setBirthDate] = useState(todayIsoDate());
  const [weight, setWeight] = useState("");
  const [withCollar, setWithCollar] = useState(false);
  const [collarId, setCollarId] = useState("");
  const [collarSerial, setCollarSerial] = useState("");
  const [collarModel, setCollarModel] = useState("");
  const [collarFirmware, setCollarFirmware] = useState("");

  const mothers = (herd.data ?? []).filter((animal) => animal.sex === "FEMALE");
  const mother = mothers.find((animal) => animal.id === motherId);
  const candidates = (known.data ?? []).filter((animal) => mother && animal.farm_id === mother.farm_id);
  const fatherBreed =
    father.mode === "existing"
      ? candidates.find((animal) => animal.id === father.id)?.breed
      : father.mode === "new"
        ? father.breed
        : null;
  // Race proposée d'après les parents tant que l'utilisateur ne l'a pas choisie lui-même.
  const proposedBreed = suggestedBreed(mother?.breed, fatherBreed);
  const breed = chosenBreed ?? proposedBreed;
  const collarComplete = !withCollar || Boolean(collarId.trim() && collarSerial.trim() && collarModel.trim() && collarFirmware.trim());

  const register = useMutation({
    mutationFn: () =>
      createBirth({
        mother_id: motherId,
        father: parentPayload(father),
        ear_tag: earTag.trim(),
        name: name.trim() || undefined,
        sex: sex as Sex,
        breed: breed.trim(),
        birth_date: birthDate,
        weight: weight ? Number(weight) : undefined,
        esp32: withCollar
          ? { device_identifier: collarId.trim(), serial_number: collarSerial.trim(), device_model: collarModel.trim(), firmware_version: collarFirmware.trim() }
          : null,
      }),
    onSuccess: async (calf) => {
      await queryClient.invalidateQueries({ queryKey: ["animals"] });
      await queryClient.invalidateQueries({ queryKey: ["animal-family"] });
      navigate(`/animals/${calf.id}`);
    },
  });

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box>
          <Button variant="text" startIcon={<BackIcon />} onClick={() => navigate("/records")}>{t("common.backToAnimals")}</Button>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
            <ChildFriendlyIcon color="primary" />
            <Typography variant="h4" component="h1">{t("birth.title")}</Typography>
          </Stack>
          <Typography color="text.secondary" sx={{ mt: 1 }}>{t("birth.subtitle")}</Typography>
        </Box>

        <Paper
          component="form"
          elevation={0}
          sx={{ p: 2.5, border: 1, borderColor: "divider" }}
          onSubmit={(event) => {
            event.preventDefault();
            register.mutate();
          }}
        >
          <Stack spacing={2.5}>
            <Typography variant="h6">{t("birth.mother")}</Typography>
            {herd.isSuccess && mothers.length === 0 ? <Alert severity="info">{t("birth.noMother")}</Alert> : null}
            <FormControl fullWidth required>
              <InputLabel id="birth-mother">{t("birth.mother")}</InputLabel>
              <Select
                labelId="birth-mother"
                label={t("birth.mother")}
                value={mother ? motherId : ""}
                onChange={(event) => {
                  setMotherId(event.target.value);
                  setFather(unknownParent);
                  setChosenBreed(null);
                }}
              >
                {mothers.map((animal) => (
                  <MenuItem key={animal.id} value={animal.id}>
                    {animal.name ? `${animal.name} (${animal.ear_tag})` : animal.ear_tag} · {enumLabel("species", animal.species)}
                    {animal.breed ? ` · ${breedLabel(animal.breed)}` : ""}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            {mother ? (
              <>
                <ParentPicker role="father" draft={father} onChange={setFather} candidates={candidates} species={mother.species} maxBirthDate={birthDate} />

                <Typography variant="h6">{t("birth.newborn")}</Typography>
                <Grid container spacing={1.5}>
                  <Grid item xs={12} md={4}>
                    <TextField label={t("animals.earTag")} value={earTag} onChange={(event) => setEarTag(event.target.value)} required fullWidth />
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <TextField label={t("animals.name")} value={name} onChange={(event) => setName(event.target.value)} fullWidth />
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <FormControl fullWidth required>
                      <InputLabel id="birth-sex">{t("animals.sex")}</InputLabel>
                      <Select labelId="birth-sex" label={t("animals.sex")} value={sex} onChange={(event) => setSex(event.target.value as Sex)}>
                        {(["FEMALE", "MALE"] as const).map((value) => (
                          <MenuItem key={value} value={value}>{enumLabel("sex", value)}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <BreedField
                      key={chosenBreed === null ? `proposed-${proposedBreed}` : "chosen"}
                      species={mother.species}
                      value={breed}
                      onChange={setChosenBreed}
                      required
                    />
                    {chosenBreed === null && proposedBreed ? (
                      <Typography variant="caption" color="text.secondary">{t("birth.suggestedBreed")}</Typography>
                    ) : null}
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <TextField
                      label={t("animals.birthDate")}
                      type="date"
                      value={birthDate}
                      onChange={(event) => setBirthDate(event.target.value)}
                      InputLabelProps={{ shrink: true }}
                      inputProps={{ max: todayIsoDate() }}
                      required
                      fullWidth
                    />
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <TextField
                      label={t("birth.birthWeightOptional")}
                      type="number"
                      value={weight}
                      onChange={(event) => setWeight(event.target.value)}
                      inputProps={{ min: 0.1, step: 0.1 }}
                      fullWidth
                    />
                  </Grid>
                </Grid>

                <FormControlLabel
                  control={<Switch checked={withCollar} onChange={(event) => setWithCollar(event.target.checked)} />}
                  label={t("birth.fitCollar")}
                  sx={{ minHeight: 44 }}
                />
                {withCollar ? (
                  <Grid container spacing={1.5}>
                    <Grid item xs={12} md={6}>
                      <TextField label={t("common.esp32DeviceId")} value={collarId} onChange={(event) => setCollarId(event.target.value)} helperText={t("animals.deviceIdHelper")} required fullWidth />
                    </Grid>
                    <Grid item xs={12} md={6}>
                      <TextField label={t("common.serialNumber")} value={collarSerial} onChange={(event) => setCollarSerial(event.target.value)} required fullWidth />
                    </Grid>
                    <Grid item xs={12} md={6}>
                      <TextField label={t("common.deviceModel")} value={collarModel} onChange={(event) => setCollarModel(event.target.value)} required fullWidth />
                    </Grid>
                    <Grid item xs={12} md={6}>
                      <TextField label={t("common.firmwareVersion")} value={collarFirmware} onChange={(event) => setCollarFirmware(event.target.value)} required fullWidth />
                    </Grid>
                  </Grid>
                ) : (
                  <Typography variant="body2" color="text.secondary">{t("birth.collarLater")}</Typography>
                )}

                {register.isError ? <Alert severity="error">{translateApiError(t, register.error, t("birth.error"))}</Alert> : null}
                <Button
                  type="submit"
                  size="large"
                  variant="contained"
                  startIcon={<ChildFriendlyIcon />}
                  disabled={
                    register.isPending ||
                    !earTag.trim() ||
                    !sex ||
                    !breed.trim() ||
                    !birthDate ||
                    birthDate > todayIsoDate() ||
                    !parentDraftComplete(father) ||
                    !collarComplete
                  }
                >
                  {t("birth.submit")}
                </Button>
              </>
            ) : null}
          </Stack>
        </Paper>
      </Stack>
    </Container>
  );
}
