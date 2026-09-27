import MedicalServicesOutlinedIcon from "@mui/icons-material/MedicalServicesOutlined";
import WifiOffIcon from "@mui/icons-material/WifiOff";
import { Alert, Box, Button, Chip, Container, MenuItem, Paper, Skeleton, Stack, TextField, Typography } from "@mui/material";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { getFarmCalendar, getMyFarms, type CalendarItem } from "../api/calendarApi";
import { isAdministrator } from "../features/authentication/access";
import { DayItems } from "../features/calendar/DayItems";
import { VetActDialog } from "../features/calendar/VetActDialog";
import { useOnline } from "../features/documents/documentHelpers";
import { SearchField } from "../features/search/SearchField";
import { matchesSearch } from "../features/search/searchText";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";

/** The veterinarian's acts, as the calendar shows them. */
export const ACT_TYPES = ["VACCINATION", "DEWORMING", "TREATMENT", "DIAGNOSIS", "SCREENING", "VISIT"] as const;
const WINDOW_DAYS = 90; // the calendar answers up to three months per request

function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** « Actes » : every veterinary act of the farm on one page, newest first, three months at a time. */
export function ActsPage() {
  const { t } = useTranslation();
  const { todayIsoDate, formatDate } = useFormatters();
  const online = useOnline();
  const user = useAuthStore((state) => state.user);
  const today = todayIsoDate();
  const [farmId, setFarmId] = useState("");
  const [type, setType] = useState<string>("");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);

  const farms = useQuery({ queryKey: ["me", "farms"], queryFn: getMyFarms });
  const actFarms = (farms.data ?? []).filter((farm) => ["FARM_OWNER", "FARM_MANAGER", "VETERINARIAN", "SYSTEM_ADMIN"].includes(farm.role_name) || isAdministrator(user));
  useEffect(() => {
    if (!farmId && actFarms.length) setFarmId(actFarms[0].farm_id);
  }, [farmId, actFarms]);
  const role = actFarms.find((farm) => farm.farm_id === farmId)?.role_name;
  const canAdd = role === "VETERINARIAN" || isAdministrator(user);

  // Page 0 = the last 90 days, page 1 = the 90 before, …
  const acts = useInfiniteQuery({
    queryKey: ["calendar", "acts", farmId],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const end = shiftDay(today, -WINDOW_DAYS * pageParam);
      const start = shiftDay(end, -(WINDOW_DAYS - 1));
      const calendar = await getFarmCalendar(farmId, start, end, { kind: "done", types: [...ACT_TYPES] });
      return { start, items: calendar.items };
    },
    getNextPageParam: (_, pages) => pages.length,
    enabled: Boolean(farmId),
  });
  const pages = acts.data?.pages ?? [];
  const oldest = pages.length ? pages[pages.length - 1].start : undefined;
  const all: CalendarItem[] = useMemo(
    () => (acts.data?.pages ?? []).flatMap((page) => page.items).sort((a, b) => (b.at ?? b.day).localeCompare(a.at ?? a.day)),
    [acts.data],
  );
  const shown = all.filter(
    (item) =>
      (!type || item.type === type) &&
      matchesSearch(query, [
        t(`calendar.types.${item.type}` as never),
        item.animal_label,
        item.actor_name,
        ...Object.values(item.data).map((value) => (Array.isArray(value) ? value.join(" ") : value)),
        ...(item.documents ?? []).map((document) => document.title),
      ]),
  );
  const counts = (value: string) => all.filter((item) => item.type === value).length;

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="space-between" alignItems={{ sm: "center" }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <MedicalServicesOutlinedIcon color="primary" />
              <Typography variant="h4" component="h1">{t("acts.title")}</Typography>
            </Stack>
            <Typography color="text.secondary" sx={{ mt: 1 }}>{t("acts.subtitle")}</Typography>
          </Box>
          {canAdd && farmId ? (
            <Button variant="contained" startIcon={<MedicalServicesOutlinedIcon />} onClick={() => setAdding(true)} sx={{ minHeight: 48, flexShrink: 0 }}>
              {t("vetAct.add")}
            </Button>
          ) : null}
        </Stack>

        {!online ? <Alert severity="info" icon={<WifiOffIcon />}>{t("calendar.offline")}</Alert> : null}
        {farms.isSuccess && actFarms.length === 0 ? <Alert severity="info">{t("calendar.noFarm")}</Alert> : null}

        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems={{ md: "center" }}>
          {actFarms.length > 1 ? (
            <TextField select label={t("common.farm")} value={farmId} onChange={(event) => setFarmId(event.target.value)} sx={{ minWidth: 220 }}>
              {actFarms.map((farm) => <MenuItem key={farm.farm_id} value={farm.farm_id}>{farm.name}</MenuItem>)}
            </TextField>
          ) : null}
          <Box sx={{ flexGrow: 1 }}>
            <SearchField value={query} onChange={setQuery} placeholder={t("acts.searchPlaceholder")} />
          </Box>
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" role="group" aria-label={t("calendar.typeLabel")}>
          <Chip label={`${t("calendar.allTypes")} (${all.length})`} color={type ? "default" : "primary"} onClick={() => setType("")} sx={{ minHeight: 40 }} />
          {ACT_TYPES.map((value) => (
            <Chip key={value} label={`${t(`calendar.types.${value}`)} (${counts(value)})`} color={type === value ? "primary" : "default"} onClick={() => setType(value)} sx={{ minHeight: 40 }} />
          ))}
        </Stack>

        {acts.isError ? (
          <Alert severity="error" action={<Button color="inherit" onClick={() => void acts.refetch()}>{t("calendar.retry")}</Button>}>{t("acts.loadError")}</Alert>
        ) : null}
        <Paper elevation={0} sx={{ px: { xs: 1.5, sm: 2.5 }, py: 1, border: 1, borderColor: "divider" }}>
          {acts.isPending && farmId ? (
            <Stack spacing={1} sx={{ py: 1 }}>{[0, 1, 2, 3].map((index) => <Skeleton key={index} variant="rounded" height={52} />)}</Stack>
          ) : (
            <DayItems items={shown} withDate emptyText={query ? t("search.noResult", { query }) : t("acts.empty")} />
          )}
        </Paper>
        {oldest ? (
          <Stack alignItems="center" spacing={1}>
            <Typography variant="body2" color="text.secondary">{t("acts.since", { date: formatDate(oldest) })}</Typography>
            <Button variant="outlined" onClick={() => void acts.fetchNextPage()} disabled={acts.isFetchingNextPage} sx={{ minHeight: 44 }}>
              {t("acts.older")}
            </Button>
          </Stack>
        ) : null}
      </Stack>
      <VetActDialog open={adding} farmId={farmId} day={today} onClose={() => setAdding(false)} onSaved={() => void acts.refetch()} />
    </Container>
  );
}
