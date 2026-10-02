import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import ShowChartIcon from "@mui/icons-material/ShowChart";
import TableRowsOutlinedIcon from "@mui/icons-material/TableRowsOutlined";
import {
  Alert,
  Box,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { LineChart } from "@mui/x-charts/LineChart";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { getHerdCollarCurves, type AnimalCurves, type CurvePeriod, type CurvePoint } from "../../api/collarsApi";
import { getFarms } from "../../api/operationsApi";
import { translateAlertMessage, translateAlertTitle } from "../../i18n/backendText";
import { useFormatters } from "../../i18n/format";

const REFRESH_MS = 60_000;
type Measure = "activity" | "rest" | "rumination";
const MEASURES: Measure[] = ["activity", "rest", "rumination"];
// Time axis graduations: every 3 hours over a day, every day over a week (readable on a phone).
const THREE_HOURS = 3 * 3600_000;
const ONE_DAY = 24 * 3600_000;

/** The farm's cows as seen by their collars: open alerts, then one chart per measure
 * (one line per cow, its colour kept whatever the period), and the same data as a table. */
export function HerdCollarPanel() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { formatDateTime, formatAxisTime, enumLabel } = useFormatters();
  const [farmId, setFarmId] = useState("");
  const [period, setPeriod] = useState<CurvePeriod>("24h");
  const [view, setView] = useState<"charts" | "table">("charts");

  const farms = useQuery({ queryKey: ["operations", "farms"], queryFn: getFarms });
  useEffect(() => {
    if (!farmId && farms.data?.length) setFarmId(farms.data[0].id);
  }, [farmId, farms.data]);
  const curves = useQuery({
    queryKey: ["herd-collar-curves", farmId, period],
    queryFn: () => getHerdCollarCurves(farmId, period),
    enabled: Boolean(farmId),
    refetchInterval: REFRESH_MS,
  });

  const palette = theme.palette.chart.series;
  // Colour follows the cow (its place in the herd list), never its rank in a filter.
  const charted = useMemo(
    () => (curves.data?.animals ?? []).slice(0, palette.length).filter((cow) => cow.points.length > 0),
    [curves.data, palette.length],
  );
  const colourOf = useMemo(() => {
    const colours = new Map<string, string>();
    (curves.data?.animals ?? []).slice(0, palette.length).forEach((cow, index) => colours.set(cow.animal_id, palette[index]));
    return colours;
  }, [curves.data, palette]);
  const times = useMemo(() => {
    const all = new Set<number>();
    charted.forEach((cow) => cow.points.forEach((point) => all.add(new Date(point.at).getTime())));
    return [...all].sort((a, b) => a - b).map((at) => new Date(at));
  }, [charted]);

  if (farms.isPending) return <Skeleton variant="rounded" height={320} />;
  if (farms.data?.length === 0) return null;

  const data = curves.data;
  const withoutData = (data?.animals ?? []).filter((cow) => cow.points.length === 0);
  const beyondPalette = Math.max(0, (data?.animals.length ?? 0) - palette.length);
  const perBucket = t(period === "24h" ? "collars.per15min" : "collars.perHour");

  return (
    <Paper elevation={0} sx={{ p: { xs: 2, md: 3 }, border: 1, borderColor: "divider" }}>
      <Stack spacing={2.5}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ md: "center" }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <ShowChartIcon color="primary" />
              <Typography variant="h5" component="h2">{t("collars.title")}</Typography>
            </Stack>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>{t("collars.subtitle")}</Typography>
          </Box>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            {(farms.data?.length ?? 0) > 1 ? (
              <FormControl sx={{ minWidth: 220 }}>
                <InputLabel id="collar-farm">{t("collars.farm")}</InputLabel>
                <Select labelId="collar-farm" label={t("collars.farm")} value={farmId} onChange={(event) => setFarmId(event.target.value)}>
                  {(farms.data ?? []).map((farm) => <MenuItem key={farm.id} value={farm.id}>{farm.name}</MenuItem>)}
                </Select>
              </FormControl>
            ) : null}
            <ToggleButtonGroup exclusive value={period} onChange={(_, value: CurvePeriod | null) => value && setPeriod(value)} aria-label={t("collars.period")}>
              <ToggleButton value="24h" sx={{ minHeight: 44, px: 2 }}>{t("collars.last24h")}</ToggleButton>
              <ToggleButton value="7d" sx={{ minHeight: 44, px: 2 }}>{t("collars.last7d")}</ToggleButton>
            </ToggleButtonGroup>
            <ToggleButtonGroup exclusive value={view} onChange={(_, value: "charts" | "table" | null) => value && setView(value)} aria-label={t("collars.view")}>
              <ToggleButton value="charts" aria-label={t("collars.chartsView")} sx={{ minHeight: 44, minWidth: 44 }}><ShowChartIcon /></ToggleButton>
              <ToggleButton value="table" aria-label={t("collars.tableView")} sx={{ minHeight: 44, minWidth: 44 }}><TableRowsOutlinedIcon /></ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </Stack>

        {curves.isError ? <Alert severity="error">{t("collars.loadError")}</Alert> : null}
        {curves.isPending ? <Skeleton variant="rounded" height={260} /> : null}

        {data ? (
          <>
            <Box>
              <Typography variant="h6" component="h3" sx={{ mb: 1 }}>{t("collars.alertsTitle")}</Typography>
              {data.alerts.length === 0 ? (
                <Typography color="text.secondary">{t("collars.noAlerts")}</Typography>
              ) : (
                <Stack spacing={1}>
                  {data.alerts.map((alert) => {
                    const critical = alert.severity === "CRITICAL";
                    return (
                      <Paper key={alert.id} variant="outlined" sx={{ p: 1.5, borderColor: critical ? "error.main" : "warning.main" }}>
                        <Stack direction="row" spacing={1.5} alignItems="flex-start">
                          {critical ? <ErrorOutlineIcon color="error" /> : <ReportProblemOutlinedIcon color="warning" />}
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                              <Typography fontWeight={700}>{translateAlertTitle(t, alert.title)}</Typography>
                              <Chip size="small" label={enumLabel("alertSeverity", alert.severity)} color={critical ? "error" : "warning"} />
                            </Stack>
                            <Typography color="text.secondary">{translateAlertMessage(t, alert.message)}</Typography>
                            <Typography variant="body2" color="text.secondary">{formatDateTime(alert.occurred_at)}</Typography>
                          </Box>
                        </Stack>
                      </Paper>
                    );
                  })}
                  <Typography component={RouterLink} to="/alerts" color="primary" sx={{ fontWeight: 700 }}>{t("collars.allAlerts")}</Typography>
                </Stack>
              )}
            </Box>

            {data.animals.length === 0 ? <Alert severity="info">{t("collars.noCows")}</Alert> : null}
            {data.animals.length > 0 && charted.length === 0 ? <Alert severity="info">{t("collars.noReports")}</Alert> : null}

            {view === "charts" && charted.length > 0 ? (
              <Stack spacing={3}>
                {MEASURES.map((measure) => (
                  <MeasureChart
                    key={measure}
                    title={t(`collars.measure.${measure}`)}
                    unit={t(`collars.unit.${measure}`, { per: perBucket })}
                    measure={measure}
                    cows={charted}
                    times={times}
                    colourOf={colourOf}
                    formatAxis={(value) => formatAxisTime(value, period === "7d")}
                    tickStep={period === "24h" ? THREE_HOURS : ONE_DAY}
                    formatTooltipTime={(value) => formatDateTime(value)}
                  />
                ))}
              </Stack>
            ) : null}

            {view === "table" && data.animals.length > 0 ? <CurvesTable cows={data.animals} /> : null}

            {withoutData.length > 0 && data.animals.length > withoutData.length ? (
              <Typography variant="body2" color="text.secondary">
                {t("collars.withoutData", { names: withoutData.map((cow) => cow.label).join(", ") })}
              </Typography>
            ) : null}
            {beyondPalette > 0 ? <Typography variant="body2" color="text.secondary">{t("collars.tooMany", { count: palette.length })}</Typography> : null}
          </>
        ) : null}
      </Stack>
    </Paper>
  );
}

function MeasureChart({ title, unit, measure, cows, times, colourOf, formatAxis, formatTooltipTime, tickStep }: {
  title: string;
  unit: string;
  measure: Measure;
  cows: AnimalCurves[];
  times: Date[];
  colourOf: Map<string, string>;
  formatAxis: (value: Date) => string;
  formatTooltipTime: (value: Date) => string;
  tickStep: number;
}) {
  const theme = useTheme();
  const series = cows.map((cow) => {
    const byTime = new Map(cow.points.map((point: CurvePoint) => [new Date(point.at).getTime(), point[measure]]));
    return {
      id: cow.animal_id,
      label: cow.label,
      color: colourOf.get(cow.animal_id),
      // A missing interval stays a gap (the collar sent nothing), never a zero.
      data: times.map((time) => byTime.get(time.getTime()) ?? null),
      showMark: false,
      connectNulls: false,
      valueFormatter: (value: number | null) => (value == null ? "—" : String(value)),
    };
  });
  return (
    <Box>
      <Typography variant="h6" component="h3">{title}</Typography>
      <Typography variant="body2" color="text.secondary">{unit}</Typography>
      <LineChart
        height={260}
        xAxis={[{ data: times, scaleType: "time", tickMinStep: tickStep, valueFormatter: (value: Date, context) => (context.location === "tooltip" ? formatTooltipTime(value) : formatAxis(value)) }]}
        yAxis={[{ min: 0 }]}
        series={series}
        grid={{ horizontal: true }}
        margin={{ top: 56, right: 16, bottom: 32, left: 48 }}
        slotProps={{ legend: { direction: "row", position: { vertical: "top", horizontal: "left" }, labelStyle: { fill: theme.palette.text.primary, fontSize: 14 } } }}
        sx={{
          "& .MuiLineElement-root": { strokeWidth: 2 },
          "& .MuiChartsAxis-tickLabel": { fill: theme.palette.text.secondary },
          "& .MuiChartsGrid-line": { stroke: theme.palette.divider },
        }}
      />
    </Box>
  );
}

/** The same figures as the charts, summed over the period: readable without colours. */
function CurvesTable({ cows }: { cows: AnimalCurves[] }) {
  const { t } = useTranslation();
  const { formatDateTime } = useFormatters();
  const hours = (minutes: number) => (minutes / 60).toFixed(1);
  return (
    <TableContainer>
      <Table size="small" aria-label={t("collars.tableView")}>
        <TableHead>
          <TableRow>
            <TableCell>{t("collars.table.cow")}</TableCell>
            <TableCell>{t("collars.table.collar")}</TableCell>
            <TableCell align="right">{t("collars.table.steps")}</TableCell>
            <TableCell align="right">{t("collars.table.rest")}</TableCell>
            <TableCell align="right">{t("collars.table.rumination")}</TableCell>
            <TableCell align="right">{t("collars.table.battery")}</TableCell>
            <TableCell>{t("collars.table.lastReport")}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {cows.map((cow) => {
            const sum = (pick: (point: CurvePoint) => number | null) => cow.points.reduce((total, point) => total + (pick(point) ?? 0), 0);
            const measured = cow.points.some((point) => point.rumination != null);
            return (
              <TableRow key={cow.animal_id}>
                <TableCell sx={{ fontWeight: 700 }}>{cow.label}</TableCell>
                <TableCell>{cow.collar ?? "—"}</TableCell>
                <TableCell align="right">{cow.points.length ? sum((point) => point.activity) : "—"}</TableCell>
                <TableCell align="right">{cow.points.length ? hours(sum((point) => point.rest)) : "—"}</TableCell>
                <TableCell align="right">{measured ? hours(sum((point) => point.rumination)) : "—"}</TableCell>
                <TableCell align="right">{cow.battery_mv == null ? "—" : `${(cow.battery_mv / 1000).toFixed(2)} V`}</TableCell>
                <TableCell>{cow.last_report_at ? formatDateTime(cow.last_report_at) : t("collars.never")}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
