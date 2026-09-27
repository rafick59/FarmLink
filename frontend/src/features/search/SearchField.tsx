import ClearIcon from "@mui/icons-material/Clear";
import SearchIcon from "@mui/icons-material/Search";
import { IconButton, InputAdornment, TextField } from "@mui/material";
import { useTranslation } from "react-i18next";

type SearchFieldProps = {
  value: string;
  onChange: (value: string) => void;
  /** What can be searched, e.g. « Nom, numéro, collier… ». */
  placeholder: string;
  label?: string;
  autoFocus?: boolean;
};

/** The search bar of each page: large enough for a gloved thumb, cleared in one touch. */
export function SearchField({ value, onChange, placeholder, label, autoFocus }: SearchFieldProps) {
  const { t } = useTranslation();
  return (
    <TextField
      type="search"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      label={label ?? t("search.label")}
      placeholder={placeholder}
      fullWidth
      autoFocus={autoFocus}
      inputProps={{ "aria-label": label ?? t("search.label"), enterKeyHint: "search" }}
      InputProps={{
        startAdornment: (
          <InputAdornment position="start">
            <SearchIcon aria-hidden />
          </InputAdornment>
        ),
        endAdornment: value ? (
          <InputAdornment position="end">
            <IconButton aria-label={t("search.clear")} onClick={() => onChange("")} edge="end" sx={{ width: 44, height: 44 }}>
              <ClearIcon />
            </IconButton>
          </InputAdornment>
        ) : undefined,
      }}
      sx={{ "& input::-webkit-search-cancel-button": { display: "none" } }}
    />
  );
}
