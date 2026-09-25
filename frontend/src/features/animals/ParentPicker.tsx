import AddIcon from "@mui/icons-material/Add";
import FemaleIcon from "@mui/icons-material/Female";
import MaleIcon from "@mui/icons-material/Male";
import RemoveIcon from "@mui/icons-material/Remove";
import {
  Box,
  Button,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { useFormatters } from "../../i18n/format";
import type { Animal, Species } from "../../types/livestock";
import { BreedField } from "./BreedField";
import { newAncestor, unknownParent, type ParentDraft, type ParentRole } from "./parentDraft";

function candidateLabel(animal: Animal, breedLabel: (breed: string) => string, offFarm: string) {
  const title = animal.name ? `${animal.name} (${animal.ear_tag})` : animal.ear_tag;
  const details = [animal.breed ? breedLabel(animal.breed) : null, animal.origin === "ANCESTOR" ? offFarm : null].filter(Boolean);
  return details.length ? `${title} · ${details.join(" · ")}` : title;
}

export function ParentPicker({
  role,
  draft,
  onChange,
  candidates,
  species,
  childName,
  maxBirthDate,
}: {
  role: ParentRole;
  draft: ParentDraft;
  onChange: (draft: ParentDraft) => void;
  /** Animaux déjà enregistrés pouvant être choisis (ferme + ancêtres), toutes espèces confondues. */
  candidates: Animal[];
  species: Species;
  /** Nom de l'enfant, pour les niveaux profonds (« Mère de Rosa ») ; absent au premier niveau. */
  childName?: string;
  /** Le parent doit être né avant son petit. */
  maxBirthDate?: string;
}) {
  const { t } = useTranslation();
  const { breedLabel } = useFormatters();
  const selectId = useId();
  const sex = role === "mother" ? "FEMALE" : "MALE";
  const options = candidates.filter((animal) => animal.species === species && animal.sex === sex);
  const title = childName ? t(role === "mother" ? "pedigree.motherOf" : "pedigree.fatherOf", { name: childName }) : t(`pedigree.${role}`);
  const RoleIcon = role === "mother" ? FemaleIcon : MaleIcon;

  return (
    <Paper
      variant="outlined"
      sx={{ p: 1.5, borderInlineStartWidth: 4, borderInlineStartColor: role === "mother" ? "secondary.main" : "primary.main" }}
    >
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} alignItems="center">
          <RoleIcon fontSize="small" aria-hidden />
          <Typography fontWeight={700}>{title}</Typography>
        </Stack>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={draft.mode}
          aria-label={title}
          onChange={(_, mode: ParentDraft["mode"] | null) => {
            if (!mode || mode === draft.mode) return;
            onChange(mode === "unknown" ? unknownParent : mode === "existing" ? { mode: "existing", id: "" } : newAncestor());
          }}
          sx={{ flexWrap: "wrap", "& .MuiToggleButton-root": { minHeight: 44, textTransform: "none", fontWeight: 700 } }}
        >
          <ToggleButton value="unknown">{t("pedigree.unknown")}</ToggleButton>
          <ToggleButton value="existing">{t("pedigree.existing")}</ToggleButton>
          <ToggleButton value="new">{t("pedigree.new")}</ToggleButton>
        </ToggleButtonGroup>

        {draft.mode === "existing" ? (
          options.length ? (
            <FormControl fullWidth required>
              <InputLabel id={selectId}>{t("pedigree.chooseAnimal")}</InputLabel>
              <Select labelId={selectId} label={t("pedigree.chooseAnimal")} value={draft.id} onChange={(event) => onChange({ mode: "existing", id: event.target.value })}>
                {options.map((animal) => (
                  <MenuItem key={animal.id} value={animal.id}>
                    {candidateLabel(animal, breedLabel, t("pedigree.offFarm"))}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          ) : (
            <Typography variant="body2" color="text.secondary">{t("pedigree.noCandidate")}</Typography>
          )
        ) : null}

        {draft.mode === "new" ? (
          <>
            <Grid container spacing={1.5}>
              <Grid item xs={12} sm={6}>
                <TextField
                  label={t("pedigree.name")}
                  value={draft.name}
                  onChange={(event) => onChange({ ...draft, name: event.target.value })}
                  error={!draft.name.trim() && !draft.earTag.trim()}
                  helperText={!draft.name.trim() && !draft.earTag.trim() ? t("pedigree.nameOrTagRequired") : undefined}
                  fullWidth
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label={t("pedigree.tag")} value={draft.earTag} onChange={(event) => onChange({ ...draft, earTag: event.target.value })} fullWidth />
              </Grid>
              <Grid item xs={12} sm={6}>
                <BreedField species={species} value={draft.breed} onChange={(breed) => onChange({ ...draft, breed })} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label={t("pedigree.birthDateOptional")}
                  type="date"
                  value={draft.birthDate}
                  onChange={(event) => onChange({ ...draft, birthDate: event.target.value })}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ max: maxBirthDate }}
                  fullWidth
                />
              </Grid>
            </Grid>
            <Box>
              <Button
                variant="text"
                startIcon={draft.showParents ? <RemoveIcon /> : <AddIcon />}
                onClick={() => onChange({ ...draft, showParents: !draft.showParents })}
              >
                {draft.showParents ? t("pedigree.hideParents") : t("pedigree.addParents")}
              </Button>
            </Box>
            {draft.showParents ? (
              <Stack spacing={1.5} sx={{ paddingInlineStart: { xs: 1, sm: 2 } }}>
                {(["mother", "father"] as const).map((parentRole) => (
                  <ParentPicker
                    key={parentRole}
                    role={parentRole}
                    draft={draft[parentRole]}
                    onChange={(parent) => onChange({ ...draft, [parentRole]: parent })}
                    candidates={candidates}
                    species={species}
                    childName={draft.name.trim() || draft.earTag.trim() || title}
                    maxBirthDate={draft.birthDate || maxBirthDate}
                  />
                ))}
              </Stack>
            ) : null}
          </>
        ) : null}
      </Stack>
    </Paper>
  );
}
