import AddIcon from "@mui/icons-material/Add";
import ChildFriendlyIcon from "@mui/icons-material/ChildFriendly";
import { Alert, Box, Button, Chip, Grid, MenuItem, Pagination, Paper, Skeleton, Stack, TextField, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";

import { getAnimals } from "../../api/livestockApi";
import { useFormatters } from "../../i18n/format";
import type { Animal, Species } from "../../types/livestock";
import { SearchField } from "../search/SearchField";
import { matchesSearch } from "../search/searchText";
import { LEFT_HERD_STATUSES } from "./herdStatus";
import { PAGE_SIZE, pageOf } from "./pagination";

type HerdFilter = "herd" | "left" | "all";


/** The herd's register: every animal as a card, searched, filtered, a page at a time. */
export function AnimalRegister({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation();
  const { enumLabel, breedLabel, formatDate, formatAge } = useFormatters();
  const navigate = useNavigate();
  const animals = useQuery({ queryKey: ["animals"], queryFn: getAnimals });
  const [query, setQuery] = useState("");
  const [herdFilter, setHerdFilter] = useState<HerdFilter>("herd");
  const [species, setSpecies] = useState<Species | "">("");
  const [page, setPage] = useState(1);
  const top = useRef<HTMLDivElement | null>(null);

  const inHerd = (animal: Animal) => !LEFT_HERD_STATUSES.includes(animal.status);
  const all = animals.data ?? [];
  const found = useMemo(
    () =>
      all.filter(
        (animal) =>
          (herdFilter === "all" || (herdFilter === "herd") === inHerd(animal)) &&
          (!species || animal.species === species) &&
          matchesSearch(query, [
            animal.ear_tag,
            animal.name,
            animal.breed,
            animal.breed ? breedLabel(animal.breed) : "",
            enumLabel("species", animal.species),
            animal.sex ? enumLabel("sex", animal.sex) : "",
            animal.esp32_device?.device_identifier,
          ]),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, herdFilter, species, query],
  );
  useEffect(() => setPage(1), [herdFilter, species, query]);
  const shown = pageOf(found, page);
  const speciesPresent = [...new Set(all.map((animal) => animal.species))];
  const countFor = (value: HerdFilter) => (value === "all" ? all.length : all.filter((animal) => (value === "herd") === inHerd(animal)).length);

  return (
    <Stack spacing={2} ref={top}>
      {canManage ? (
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate("/records/animals/new")} sx={{ minHeight: 48 }}>
            {t("register.addAnimal")}
          </Button>
          <Button variant="outlined" startIcon={<ChildFriendlyIcon />} onClick={() => navigate("/animals/births/new")} sx={{ minHeight: 48 }}>
            {t("animals.declareBirth")}
          </Button>
        </Stack>
      ) : null}

      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }}>
        <Box sx={{ flexGrow: 1 }}>
          <SearchField value={query} onChange={setQuery} placeholder={t("register.searchPlaceholder")} />
        </Box>
        {speciesPresent.length > 1 ? (
          <TextField select label={t("animals.species")} value={species} onChange={(event) => setSpecies(event.target.value as Species | "")} sx={{ minWidth: 180 }}>
            <MenuItem value="">{t("register.allSpecies")}</MenuItem>
            {speciesPresent.map((value) => <MenuItem key={value} value={value}>{enumLabel("species", value)}</MenuItem>)}
          </TextField>
        ) : null}
      </Stack>
      {all.length ? (
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" role="group" aria-label={t("movements.filterLabel")}>
          {(["herd", "left", "all"] as const).map((value) => (
            <Chip
              key={value}
              label={t(`movements.filter.${value}`, { count: countFor(value) })}
              color={herdFilter === value ? "primary" : "default"}
              onClick={() => setHerdFilter(value)}
              sx={{ minHeight: 40 }}
            />
          ))}
        </Stack>
      ) : null}

      {animals.isPending ? (
        <Grid container spacing={2}>{[0, 1, 2].map((index) => <Grid item xs={12} md={6} lg={4} key={index}><Skeleton variant="rounded" height={180} /></Grid>)}</Grid>
      ) : null}
      {animals.isError ? <Alert severity="error">{t("animals.loadError")}</Alert> : null}
      {animals.data?.length === 0 ? <Alert severity="info">{t("animals.empty")}</Alert> : null}
      {all.length && found.length === 0 ? <Typography color="text.secondary">{query ? t("search.noResult", { query }) : t("movements.filterEmpty")}</Typography> : null}
      {found.length ? (
        <Typography variant="body2" color="text.secondary" aria-live="polite">
          {t("register.showing", { from: (shown.page - 1) * PAGE_SIZE + 1, to: (shown.page - 1) * PAGE_SIZE + shown.items.length, total: found.length })}
        </Typography>
      ) : null}

      <Grid container spacing={2}>
        {shown.items.map((animal, index) => (
          <Grid item xs={12} sm={6} lg={4} key={animal.id}>
            <Paper
              elevation={0}
              component={RouterLink}
              to={`/animals/${animal.id}`}
              sx={{ p: 2.5, border: 1, borderColor: "divider", height: "100%", display: "block", color: "inherit", textDecoration: "none", "&:hover": { borderColor: "primary.main" }, "&:focus-visible": { outline: 3, outlineColor: "primary.main", outlineOffset: 2 } }}
            >
              <Stack spacing={1.25}>
                <Stack direction="row" justifyContent="space-between" spacing={1} alignItems="flex-start">
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                    <Box component="span" aria-hidden sx={{ minWidth: 32, height: 32, px: 0.75, borderRadius: 2, display: "grid", placeItems: "center", bgcolor: "action.selected", fontWeight: 700, fontSize: "0.875rem" }}>
                      {(shown.page - 1) * PAGE_SIZE + index + 1}
                    </Box>
                    <Typography variant="h6" noWrap>{animal.name ?? animal.ear_tag}</Typography>
                  </Stack>
                  <Chip label={enumLabel("animalStatus", animal.status)} size="small" color={animal.status === "ACTIVE" ? "success" : "warning"} />
                </Stack>
                <Typography color="text.secondary">
                  {animal.ear_tag} · {enumLabel("species", animal.species)}
                  {animal.sex ? ` · ${enumLabel("sex", animal.sex)}` : ""}
                  {animal.breed ? ` · ${breedLabel(animal.breed)}` : ""}
                </Typography>
                <Typography variant="body2">{animal.birth_date ? t("animals.born", { date: formatDate(animal.birth_date), age: formatAge(animal.birth_date) }) : t("common.birthDateUnknown")}</Typography>
                <Typography variant="body2">{t("animals.weight", { value: animal.weight == null ? t("common.notRecorded") : t("common.kilograms", { value: animal.weight }) })}</Typography>
                <Typography variant="body2">{t("animals.esp32", { value: animal.esp32_device?.device_identifier ?? t("common.notAssigned") })}</Typography>
                <Typography variant="body2">{t("animals.battery", { value: animal.esp32_device?.battery_level == null ? "—" : t("common.percent", { value: animal.esp32_device.battery_level }) })}</Typography>
              </Stack>
            </Paper>
          </Grid>
        ))}
      </Grid>

      {shown.pages > 1 ? (
        <Stack alignItems="center" sx={{ pt: 1 }}>
          <Pagination
            count={shown.pages}
            page={shown.page}
            onChange={(_, value) => {
              setPage(value);
              top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            color="primary"
            size="large"
            siblingCount={1}
            getItemAriaLabel={(type, value) => (type === "page" ? t("register.page", { page: value }) : t(`register.${type === "next" ? "nextPage" : type === "previous" ? "previousPage" : type === "first" ? "firstPage" : "lastPage"}`))}
          />
        </Stack>
      ) : null}
    </Stack>
  );
}
