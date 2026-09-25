import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { getAnimalsWithAncestors, updateAnimal } from "../../api/livestockApi";
import { translateApiError } from "../../i18n/backendText";
import { useFormatters } from "../../i18n/format";
import type { Animal, Sex } from "../../types/livestock";
import { BreedField } from "./BreedField";
import { ParentPicker } from "./ParentPicker";
import { existingParent, parentDraftComplete, parentPayload, type ParentDraft } from "./parentDraft";

/** Compléter ou corriger un animal : nom, sexe, race, date de naissance, parents et lignée. */
export function EditAnimalDialog({ animal, open, onClose }: { animal: Animal; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { enumLabel, todayIsoDate } = useFormatters();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const queryClient = useQueryClient();
  const initialMother = existingParent(animal.mother_id);
  const initialFather = existingParent(animal.father_id);
  const [name, setName] = useState(animal.name ?? "");
  const [sex, setSex] = useState<Sex | "">((animal.sex as Sex | null) ?? "");
  const [breed, setBreed] = useState(animal.breed ?? "");
  const [birthDate, setBirthDate] = useState(animal.birth_date ?? "");
  const [mother, setMother] = useState<ParentDraft>(initialMother);
  const [father, setFather] = useState<ParentDraft>(initialFather);
  const known = useQuery({ queryKey: ["animals", "with-ancestors"], queryFn: getAnimalsWithAncestors, enabled: open });
  const candidates = (known.data ?? []).filter((candidate) => candidate.farm_id === animal.farm_id && candidate.id !== animal.id);
  const changed = (draft: ParentDraft, initial: ParentDraft) => JSON.stringify(draft) !== JSON.stringify(initial);

  const save = useMutation({
    mutationFn: () =>
      updateAnimal(animal.id, {
        ...(name.trim() !== (animal.name ?? "") ? { name: name.trim() } : {}),
        ...(sex && sex !== animal.sex ? { sex } : {}),
        ...(breed.trim() && breed.trim() !== animal.breed ? { breed: breed.trim() } : {}),
        ...(birthDate && birthDate !== animal.birth_date ? { birth_date: birthDate } : {}),
        ...(changed(mother, initialMother) ? { mother: parentPayload(mother) } : {}),
        ...(changed(father, initialFather) ? { father: parentPayload(father) } : {}),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["animal", animal.id] }),
        queryClient.invalidateQueries({ queryKey: ["animals"] }),
        queryClient.invalidateQueries({ queryKey: ["animal-family"] }),
      ]);
      onClose();
    },
  });

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" fullScreen={fullScreen}>
      <DialogTitle>{t("editAnimal.title")}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Grid container spacing={1.5}>
            <Grid item xs={12} sm={6}>
              <TextField label={t("animals.name")} value={name} onChange={(event) => setName(event.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth>
                <InputLabel id="edit-animal-sex">{t("animals.sex")}</InputLabel>
                <Select labelId="edit-animal-sex" label={t("animals.sex")} value={sex} onChange={(event) => setSex(event.target.value as Sex)}>
                  {(["FEMALE", "MALE"] as const).map((value) => (
                    <MenuItem key={value} value={value}>{enumLabel("sex", value)}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <BreedField species={animal.species} value={breed} onChange={setBreed} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label={t("animals.birthDate")}
                type="date"
                value={birthDate}
                onChange={(event) => setBirthDate(event.target.value)}
                InputLabelProps={{ shrink: true }}
                inputProps={{ max: todayIsoDate() }}
                fullWidth
              />
            </Grid>
          </Grid>
          <Stack spacing={0.5}>
            <Typography fontWeight={700}>{t("pedigree.title")}</Typography>
            <Typography variant="body2" color="text.secondary">{t("pedigree.help")}</Typography>
          </Stack>
          <ParentPicker role="mother" draft={mother} onChange={setMother} candidates={candidates} species={animal.species} maxBirthDate={birthDate || todayIsoDate()} />
          <ParentPicker role="father" draft={father} onChange={setFather} candidates={candidates} species={animal.species} maxBirthDate={birthDate || todayIsoDate()} />
          {save.isError ? <Alert severity="error">{translateApiError(t, save.error, t("editAnimal.error"))}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button variant="outlined" onClick={onClose}>{t("editAnimal.cancel")}</Button>
        <Button
          variant="contained"
          disabled={save.isPending || !parentDraftComplete(mother) || !parentDraftComplete(father)}
          onClick={() => save.mutate()}
        >
          {t("editAnimal.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
