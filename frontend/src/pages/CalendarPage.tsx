import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import MedicalServicesOutlinedIcon from "@mui/icons-material/MedicalServicesOutlined";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import WifiOffIcon from "@mui/icons-material/WifiOff";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Container,
  IconButton,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { getFarmCalendar, getMyFarms } from "../api/calendarApi";
import { brandColors } from "../components/brand/brandColors";
import { DayItems } from "../features/calendar/DayItems";
import { VetActDialog } from "../features/calendar/VetActDialog";
import { isAdministrator } from "../features/authentication/access";
import { useAuthStore } from "../store/authStore";
import { RoleBadge } from "../features/calendar/RoleBadge";
import {
  TYPE_GROUPS,
  monthGrid,
  monthOf,
  monthRange,
  shiftMonth,
  summariseByDay,
  type TypeGroup,
} from "../features/calendar/calendarModel";
import { useOnline } from "../features/documents/documentHelpers";
import { useFormatters } from "../i18n/format";

type Kind = "all" | "done" | "todo";

export function CalendarPage() {
  const { t, i18n } = useTranslation();
  const { enumLabel, todayIsoDate } = useFormatters();
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up("md"));
  const online = useOnline();
  const today = todayIsoDate();

  const [farmId, setFarmId] = useState("");
  // A notification opens the calendar on the day of the act (?day=YYYY-MM-DD).
  const [params] = useSearchParams();
  const linkedDay = /^\d{4}-\d{2}-\d{2}$/.test(params.get("day") ?? "") ? (params.get("day") as string) : null;
  const [month, setMonth] = useState(monthOf(linkedDay ?? today));
  const [selectedDay, setSelectedDay] = useState<string>(linkedDay ?? today);
  const user = useAuthStore((state) => state.user);
  const [addingAct, setAddingAct] = useState(false);
  const [person, setPerson] = useState("");
  const [role, setRole] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [group, setGroup] = useState<TypeGroup | "">("");

  const farms = useQuery({ queryKey: ["me", "farms"], queryFn: getMyFarms });
  useEffect(() => {
    if (!farmId && farms.data?.length) setFarmId(farms.data[0].farm_id);
  }, [farmId, farms.data]);

  const { start, end } = monthRange(month);
  const calendar = useQuery({
    queryKey: ["calendar", farmId, month, person, role, kind, group],
    queryFn: () =>
      getFarmCalendar(farmId, start, end, {
        actor_id: person || undefined,
        role: role || undefined,
        kind: kind === "all" ? undefined : kind,
        types: group ? [...TYPE_GROUPS[group]] : undefined,
      }),
    enabled: Boolean(farmId),
  });
  const days = useMemo(() => summariseByDay(calendar.data?.items ?? []), [calendar.data]);
  const locale = i18n.language === "ar" ? "ar-TN" : "fr-FR";
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${start}T00:00:00Z`),
  );
  const weekdayFormat = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const weekdays = Array.from({ length: 7 }, (_, index) => weekdayFormat.format(new Date(Date.UTC(2024, 0, 1 + index))));
  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
  const scope = calendar.data?.scope;
  // The veterinarian (or the administrator, to help) records acts from here.
  const canAddAct = Boolean(farmId) && (scope === "health" || isAdministrator(user));

  useEffect(() => {
    if (!linkedDay) return;
    setMonth(monthOf(linkedDay));
    setSelectedDay(linkedDay);
  }, [linkedDay]);
  useEffect(() => {
    if (!linkedDay || wide || !calendar.data) return;
    document.getElementById(`day-${linkedDay}`)?.scrollIntoView({ block: "start" });
  }, [linkedDay, wide, calendar.data]);
  const roles = [...new Set((calendar.data?.people ?? []).map((item) => item.role).filter(Boolean))] as string[];

  const goTo = (target: string) => {
    setMonth(target);
    setSelectedDay(target === monthOf(today) ? today : `${target}-01`);
  };

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={2.5}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <CalendarMonthOutlinedIcon color="primary" />
            <Typography variant="h4" component="h1">{t("calendar.title")}</Typography>
          </Stack>
          {canAddAct ? (
            <Button variant="contained" startIcon={<MedicalServicesOutlinedIcon />} onClick={() => setAddingAct(true)} sx={{ mt: 2, minHeight: 48 }}>
              {t("vetAct.add")}
            </Button>
          ) : null}
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {scope === "health" ? t("calendar.subtitleHealth") : scope === "own" ? t("calendar.subtitleOwn") : t("calendar.subtitle")}
          </Typography>
        </Box>

        {!online ? <Alert severity="info" icon={<WifiOffIcon />}>{t("calendar.offline")}</Alert> : null}
        {farms.isError ? <Alert severity="error">{t("calendar.loadError")}</Alert> : null}
        {farms.data?.length === 0 ? <Alert severity="info">{t("calendar.noFarm")}</Alert> : null}

        <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, border: 1, borderColor: "divider" }}>
          <Stack spacing={1.5}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
              <IconButton aria-label={t("calendar.previousMonth")} onClick={() => goTo(shiftMonth(month, -1))} sx={{ width: 44, height: 44 }}>
                <ChevronLeftIcon sx={{ transform: theme.direction === "rtl" ? "scaleX(-1)" : undefined }} />
              </IconButton>
              <Stack alignItems="center">
                <Typography variant="h6" component="h2" sx={{ textTransform: "capitalize" }}>{monthLabel}</Typography>
                {month !== monthOf(today) ? <Button size="small" onClick={() => goTo(monthOf(today))}>{t("calendar.today")}</Button> : null}
              </Stack>
              <IconButton aria-label={t("calendar.nextMonth")} onClick={() => goTo(shiftMonth(month, 1))} sx={{ width: 44, height: 44 }}>
                <ChevronRightIcon sx={{ transform: theme.direction === "rtl" ? "scaleX(-1)" : undefined }} />
              </IconButton>
            </Stack>
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} useFlexGap flexWrap="wrap">
              {(farms.data?.length ?? 0) > 1 ? (
                <TextField select size="small" label={t("common.farm")} value={farmId} onChange={(event) => setFarmId(event.target.value)} sx={{ minWidth: 200 }}>
                  {(farms.data ?? []).map((farm) => <MenuItem key={farm.farm_id} value={farm.farm_id}>{farm.name}</MenuItem>)}
                </TextField>
              ) : null}
              <ToggleButtonGroup exclusive size="small" value={kind} onChange={(_, value: Kind | null) => value && setKind(value)} aria-label={t("calendar.kindLabel")}>
                <ToggleButton value="all" sx={{ minHeight: 40 }}>{t("calendar.kind.all")}</ToggleButton>
                <ToggleButton value="done" sx={{ minHeight: 40 }}>{t("calendar.kind.done")}</ToggleButton>
                <ToggleButton value="todo" sx={{ minHeight: 40 }}>{t("calendar.kind.todo")}</ToggleButton>
              </ToggleButtonGroup>
              {scope !== "own" ? (
                <TextField select size="small" label={t("calendar.person")} value={person} onChange={(event) => setPerson(event.target.value)} sx={{ minWidth: 200 }}>
                  <MenuItem value="">{t("calendar.everyone")}</MenuItem>
                  {(calendar.data?.people ?? []).map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
                </TextField>
              ) : null}
              {scope === "all" ? (
                <TextField select size="small" label={t("common.role")} value={role} onChange={(event) => setRole(event.target.value)} sx={{ minWidth: 180 }}>
                  <MenuItem value="">{t("calendar.allRoles")}</MenuItem>
                  {roles.map((value) => <MenuItem key={value} value={value}>{enumLabel("role", value)}</MenuItem>)}
                </TextField>
              ) : null}
              <TextField select size="small" label={t("calendar.typeLabel")} value={group} onChange={(event) => setGroup(event.target.value as TypeGroup | "")} sx={{ minWidth: 200 }}>
                <MenuItem value="">{t("calendar.allTypes")}</MenuItem>
                {(Object.keys(TYPE_GROUPS) as TypeGroup[]).map((value) => <MenuItem key={value} value={value}>{t(`calendar.groups.${value}`)}</MenuItem>)}
              </TextField>
            </Stack>
          </Stack>
        </Paper>

        {calendar.isError ? (
          <Alert severity="error" action={<Button color="inherit" onClick={() => calendar.refetch()}>{t("calendar.retry")}</Button>}>{t("calendar.loadError")}</Alert>
        ) : null}

        {calendar.isPending && farmId ? (
          <Skeleton variant="rounded" height={wide ? 520 : 320} />
        ) : wide ? (
          <>
            <Paper elevation={0} sx={{ border: 1, borderColor: "divider", overflow: "hidden" }}>
              <Box role="grid" aria-label={monthLabel} sx={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
                {weekdays.map((weekday) => (
                  <Box key={weekday} role="columnheader" sx={{ p: 1, textAlign: "center", fontWeight: 700, fontSize: "0.8125rem", color: "text.secondary", borderBottom: 1, borderColor: "divider", textTransform: "capitalize" }}>
                    {weekday}
                  </Box>
                ))}
                {monthGrid(month).flat().map((day, index) => {
                  if (!day) return <Box key={`empty-${index}`} sx={{ minHeight: 104, borderBottom: 1, borderInlineEnd: 1, borderColor: "divider", bgcolor: "action.hover" }} />;
                  const summary = days.get(day);
                  const selected = day === selectedDay;
                  const isToday = day === today;
                  return (
                    <ButtonBase
                      key={day}
                      role="gridcell"
                      aria-selected={selected}
                      aria-label={`${dayLabel(day)} · ${t("calendar.dayCount", { done: summary ? summary.items.length - summary.todo : 0, todo: summary?.todo ?? 0 })}`}
                      onClick={() => setSelectedDay(day)}
                      sx={{
                        minHeight: 104,
                        p: 0.75,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "stretch",
                        justifyContent: "flex-start",
                        gap: 0.5,
                        textAlign: "start",
                        borderBottom: 1,
                        borderInlineEnd: 1,
                        borderColor: "divider",
                        bgcolor: selected ? alpha(brandColors.meadow, 0.12) : "transparent",
                        outline: selected ? `2px solid ${brandColors.meadow}` : "none",
                        outlineOffset: -2,
                        "&:hover": { bgcolor: alpha(brandColors.meadow, 0.08) },
                        "&.Mui-focusVisible": { outline: `3px solid ${theme.palette.primary.main}`, outlineOffset: -3 },
                      }}
                    >
                      <Box component="span" sx={{ alignSelf: "flex-start", minWidth: 28, height: 28, display: "grid", placeItems: "center", borderRadius: "50%", fontWeight: 700, bgcolor: isToday ? "primary.main" : "transparent", color: isToday ? "primary.contrastText" : "text.primary" }}>
                        {Number(day.slice(8))}
                      </Box>
                      {summary ? (
                        <Stack spacing={0.5} sx={{ minWidth: 0 }}>
                          {Object.entries(summary.doneByRole).map(([itemRole, count]) => <RoleBadge key={itemRole} role={itemRole} count={count} compact />)}
                          {summary.todo ? (
                            <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, fontSize: "0.75rem", fontWeight: 700, color: summary.overdue ? "warning.dark" : "text.secondary" }}>
                              <EventOutlinedIcon sx={{ fontSize: "1rem" }} aria-hidden />
                              {t("calendar.todoCount", { count: summary.todo })}
                            </Box>
                          ) : null}
                        </Stack>
                      ) : null}
                    </ButtonBase>
                  );
                })}
              </Box>
            </Paper>
            <Paper elevation={0} component="section" aria-labelledby="calendar-day-title" sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
              <Typography id="calendar-day-title" variant="h6" component="h2" sx={{ textTransform: "capitalize", mb: 1 }}>{dayLabel(selectedDay)}</Typography>
              <DayItems items={days.get(selectedDay)?.items ?? []} />
            </Paper>
          </>
        ) : (
          // Phone: an agenda, day by day, only the days with something.
          <Stack spacing={1.5}>
            {[...days.keys()].sort().map((day) => (
              <Paper key={day} id={`day-${day}`} elevation={0} component="section" aria-label={dayLabel(day)} sx={{ p: 2, border: 1, borderColor: day === today ? "primary.main" : "divider" }}>
                <Typography variant="subtitle1" component="h2" fontWeight={700} sx={{ textTransform: "capitalize" }}>
                  {dayLabel(day)}{day === today ? ` · ${t("calendar.today")}` : ""}
                </Typography>
                <DayItems items={days.get(day)?.items ?? []} />
              </Paper>
            ))}
            {calendar.data && days.size === 0 ? <Typography color="text.secondary">{t("calendar.emptyMonth")}</Typography> : null}
          </Stack>
        )}
        {wide && calendar.data && days.size === 0 ? <Typography color="text.secondary">{t("calendar.emptyMonth")}</Typography> : null}
      </Stack>
      <VetActDialog
        open={addingAct}
        farmId={farmId}
        day={wide ? selectedDay : today}
        onClose={() => setAddingAct(false)}
        onSaved={(day) => {
          setMonth(monthOf(day));
          setSelectedDay(day);
        }}
      />
    </Container>
  );
}
