import SearchIcon from "@mui/icons-material/Search";
import TableRowsIcon from "@mui/icons-material/TableRows";
import ViewListIcon from "@mui/icons-material/ViewList";
import ViewModuleIcon from "@mui/icons-material/ViewModule";
import {
  Chip,
  FormControl,
  Grid,
  InputAdornment,
  InputLabel,
  Link,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";

import { useFormatters } from "../../i18n/format";
import type { Animal } from "../../types/livestock";

const SEARCH_FIELDS = ["all", "earTag", "name", "species", "breed", "sex", "status", "collar"] as const;
type SearchField = (typeof SEARCH_FIELDS)[number];
const SORTS = ["earTag", "name", "age", "status"] as const;
type Sort = (typeof SORTS)[number];
const VIEWS = ["cards", "list", "table"] as const;
type View = (typeof VIEWS)[number];

const viewKey = "farmpulse.animalsView";

function readView(): View {
  try {
    const stored = window.localStorage.getItem(viewKey);
    return (VIEWS as readonly string[]).includes(stored ?? "") ? (stored as View) : "cards";
  } catch {
    return "cards";
  }
}

/** Case- and accent-insensitive: « metisse » finds « Métisse ». */
function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

const statusColor = (status: string) => (status === "ACTIVE" ? "success" : "warning");

/** The herd as a searchable roll call; every detail stays in the animal's record. */
export function AnimalList({ animals }: { animals: Animal[] }) {
  const { t } = useTranslation();
  const { enumLabel, breedLabel } = useFormatters();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [field, setField] = useState<SearchField>("all");
  const [sort, setSort] = useState<Sort>("earTag");
  const [view, setView] = useState<View>(readView);

  const chooseView = (next: View | null) => {
    if (!next) return;
    setView(next);
    try {
      window.localStorage.setItem(viewKey, next);
    } catch {
      // Storage unavailable (private browsing): the choice holds for this visit.
    }
  };

  // Search the translated labels too, so « bovin » or « femelle » match in either language.
  const values = (animal: Animal): Record<Exclude<SearchField, "all">, string> => ({
    earTag: animal.ear_tag,
    name: animal.name ?? "",
    species: `${animal.species} ${enumLabel("species", animal.species)}`,
    breed: animal.breed ? `${animal.breed} ${breedLabel(animal.breed)}` : "",
    sex: animal.sex ? `${animal.sex} ${enumLabel("sex", animal.sex)}` : "",
    status: `${animal.status} ${enumLabel("animalStatus", animal.status)}`,
    collar: animal.esp32_device?.device_identifier ?? "",
  });

  const shown = useMemo(() => {
    const needle = normalize(query);
    const matches = animals.filter((animal) => {
      if (!needle) return true;
      const candidates = values(animal);
      const haystack = field === "all" ? Object.values(candidates).join(" ") : candidates[field];
      return normalize(haystack).includes(needle);
    });
    const byTag = (a: Animal, b: Animal) =>
      a.ear_tag.localeCompare(b.ear_tag, undefined, { numeric: true });
    return [...matches].sort((a, b) => {
      if (sort === "name") return (a.name ?? a.ear_tag).localeCompare(b.name ?? b.ear_tag) || byTag(a, b);
      // Youngest first; an unknown birth date goes last.
      if (sort === "age") return (b.birth_date ?? "").localeCompare(a.birth_date ?? "") || byTag(a, b);
      if (sort === "status") return a.status.localeCompare(b.status) || byTag(a, b);
      return byTag(a, b);
    });
    // `values` only depends on the language, already covered by the translated helpers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animals, query, field, sort, enumLabel, breedLabel]);

  const describe = (animal: Animal) =>
    [
      enumLabel("species", animal.species),
      animal.sex ? enumLabel("sex", animal.sex) : null,
      animal.breed ? breedLabel(animal.breed) : null,
    ]
      .filter(Boolean)
      .join(" · ");

  const linkSx = {
    color: "inherit",
    textDecoration: "none",
    "&:hover": { borderColor: "primary.main" },
    "&:focus-visible": { outline: 3, outlineColor: "primary.main", outlineOffset: 2 },
  } as const;

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }}>
        <TextField
          label={t("animals.list.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          type="search"
          fullWidth
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon />
              </InputAdornment>
            ),
          }}
        />
        <FormControl sx={{ minWidth: { md: 220 } }} fullWidth>
          <InputLabel id="animal-search-field">{t("animals.list.searchIn")}</InputLabel>
          <Select
            labelId="animal-search-field"
            label={t("animals.list.searchIn")}
            value={field}
            onChange={(event) => setField(event.target.value as SearchField)}
          >
            {SEARCH_FIELDS.map((option) => (
              <MenuItem key={option} value={option}>
                {t(`animals.list.fields.${option}`)}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl sx={{ minWidth: { md: 220 } }} fullWidth>
          <InputLabel id="animal-sort">{t("animals.list.sort")}</InputLabel>
          <Select
            labelId="animal-sort"
            label={t("animals.list.sort")}
            value={sort}
            onChange={(event) => setSort(event.target.value as Sort)}
          >
            {SORTS.map((option) => (
              <MenuItem key={option} value={option}>
                {t(`animals.list.sortBy.${option}`)}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <ToggleButtonGroup
          exclusive
          value={view}
          onChange={(_, next: View | null) => chooseView(next)}
          aria-label={t("animals.list.view")}
          sx={{ alignSelf: { xs: "flex-start", md: "center" } }}
        >
          {VIEWS.map((option) => (
            <Tooltip key={option} title={t(`animals.list.views.${option}`)}>
              <ToggleButton value={option} aria-label={t(`animals.list.views.${option}`)} sx={{ minWidth: 48, minHeight: 48 }}>
                {option === "cards" ? <ViewModuleIcon /> : option === "list" ? <ViewListIcon /> : <TableRowsIcon />}
              </ToggleButton>
            </Tooltip>
          ))}
        </ToggleButtonGroup>
      </Stack>

      <Typography variant="body2" color="text.secondary" aria-live="polite">
        {t("animals.list.results", { count: shown.length })}
      </Typography>

      {shown.length === 0 && animals.length > 0 ? (
        <Typography color="text.secondary">{t("animals.list.noMatch")}</Typography>
      ) : null}

      {view === "cards" ? (
        <Grid container spacing={2}>
          {shown.map((animal) => (
            <Grid item xs={12} md={6} lg={4} key={animal.id}>
              <Paper
                elevation={0}
                component={RouterLink}
                to={`/records/${animal.id}`}
                sx={{ p: 2.5, border: 1, borderColor: "divider", height: "100%", display: "block", ...linkSx }}
              >
                <Stack spacing={1.25}>
                  <Stack direction="row" justifyContent="space-between" spacing={1}>
                    <Typography variant="h6">{animal.name ?? animal.ear_tag}</Typography>
                    <Chip label={enumLabel("animalStatus", animal.status)} size="small" color={statusColor(animal.status)} />
                  </Stack>
                  <Typography color="text.secondary">
                    {animal.ear_tag} · {describe(animal)}
                  </Typography>
                  <Typography variant="body2" color="primary">
                    {t("animals.openRecord")}
                  </Typography>
                </Stack>
              </Paper>
            </Grid>
          ))}
        </Grid>
      ) : null}

      {view === "list" ? (
        <Paper elevation={0} sx={{ border: 1, borderColor: "divider", overflow: "hidden" }}>
          {shown.map((animal, index) => (
            <Stack
              key={animal.id}
              component={RouterLink}
              to={`/records/${animal.id}`}
              direction="row"
              alignItems="center"
              spacing={2}
              sx={{
                ...linkSx,
                px: 2,
                py: 1.25,
                minHeight: 56,
                borderTop: index === 0 ? 0 : 1,
                borderColor: "divider",
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <Typography fontWeight={700} sx={{ minWidth: 96 }}>
                {animal.ear_tag}
              </Typography>
              <Typography sx={{ flex: 1 }} noWrap>
                {animal.name ?? "—"}
                <Typography component="span" color="text.secondary">
                  {" "}· {describe(animal)}
                </Typography>
              </Typography>
              <Chip label={enumLabel("animalStatus", animal.status)} size="small" color={statusColor(animal.status)} />
            </Stack>
          ))}
        </Paper>
      ) : null}

      {view === "table" ? (
        <TableContainer component={Paper} elevation={0} sx={{ border: 1, borderColor: "divider" }}>
          <Table size="small" aria-label={t("animals.title")}>
            <TableHead>
              <TableRow>
                {(["earTag", "name", "species", "sex", "breed", "status", "collar"] as const).map((column) => (
                  <TableCell key={column} sx={{ fontWeight: 700 }}>
                    {t(`animals.list.fields.${column}`)}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((animal) => (
                <TableRow
                  key={animal.id}
                  hover
                  onClick={() => navigate(`/records/${animal.id}`)}
                  sx={{ cursor: "pointer", "& td": { height: 48 } }}
                >
                  <TableCell>
                    {/* The link keeps the row reachable from the keyboard. */}
                    <Link
                      component={RouterLink}
                      to={`/records/${animal.id}`}
                      onClick={(event) => event.stopPropagation()}
                      fontWeight={700}
                    >
                      {animal.ear_tag}
                    </Link>
                  </TableCell>
                  <TableCell>{animal.name ?? "—"}</TableCell>
                  <TableCell>{enumLabel("species", animal.species)}</TableCell>
                  <TableCell>{animal.sex ? enumLabel("sex", animal.sex) : "—"}</TableCell>
                  <TableCell>{animal.breed ? breedLabel(animal.breed) : "—"}</TableCell>
                  <TableCell>
                    <Chip label={enumLabel("animalStatus", animal.status)} size="small" color={statusColor(animal.status)} />
                  </TableCell>
                  <TableCell>{animal.esp32_device?.device_identifier ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : null}
    </Stack>
  );
}
