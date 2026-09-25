import { FormControl, InputLabel, MenuItem, Select, Stack, TextField } from "@mui/material";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { useFormatters } from "../../i18n/format";
import type { Species } from "../../types/livestock";
import { breedsBySpecies, isListedBreed, OTHER_BREED } from "./breeds";

/**
 * Race : liste selon l'espèce, ou « Autre… » avec un nom libre.
 * `value` est le code de la liste ou le nom saisi ; "" = non choisie.
 */
export function BreedField({
  species,
  value,
  onChange,
  required = false,
  label,
}: {
  species: Species;
  value: string;
  onChange: (breed: string) => void;
  required?: boolean;
  label?: string;
}) {
  const { t } = useTranslation();
  const { breedLabel } = useFormatters();
  const labelId = useId();
  const [otherChosen, setOtherChosen] = useState(() => value !== "" && !isListedBreed(species, value));
  const showOther = otherChosen || (value !== "" && !isListedBreed(species, value));
  const fieldLabel = label ?? t("animals.breed");

  return (
    <Stack spacing={1.5} sx={{ width: "100%" }}>
      <FormControl fullWidth required={required}>
        <InputLabel id={labelId}>{fieldLabel}</InputLabel>
        <Select
          labelId={labelId}
          label={fieldLabel}
          value={showOther ? OTHER_BREED : value}
          onChange={(event) => {
            const choice = event.target.value;
            setOtherChosen(choice === OTHER_BREED);
            onChange(choice === OTHER_BREED ? "" : choice);
          }}
        >
          {[...breedsBySpecies[species], OTHER_BREED].map((breed) => (
            <MenuItem key={breed} value={breed}>
              {breedLabel(breed)}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      {showOther ? (
        <TextField
          label={t("animals.breedOtherName")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required={required}
          fullWidth
          inputProps={{ maxLength: 120 }}
        />
      ) : null}
    </Stack>
  );
}
