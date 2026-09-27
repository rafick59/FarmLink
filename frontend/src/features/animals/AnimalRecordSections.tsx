import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LocalHospitalOutlinedIcon from "@mui/icons-material/LocalHospitalOutlined";
import MonitorWeightOutlinedIcon from "@mui/icons-material/MonitorWeightOutlined";
import SensorsIcon from "@mui/icons-material/Sensors";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Chip,
  Grid,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { getAnimalMilk, getAnimalRecord, type RecordEntry } from "../../api/animalRecordApi";
import { useFormatters } from "../../i18n/format";
import type { Animal } from "../../types/livestock";
import { ActDocuments } from "../calendar/ActDocuments";
import { SearchField } from "../search/SearchField";
import { matchesSearch } from "../search/searchText";
import { HEALTH_TYPES, PRODUCTION_TYPES, entryText, useRecordFacts } from "./recordFacts";

function Section({ icon, title, count, children, defaultExpanded = false }: { icon: ReactNode; title: string; count?: number; children: ReactNode; defaultExpanded?: boolean }) {
  return (
    <Accordion defaultExpanded={defaultExpanded} disableGutters elevation={0} sx={{ border: 1, borderColor: "divider", borderRadius: 2, "&:before": { display: "none" } }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ minHeight: 56 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          {icon}
          <Typography variant="h6" component="h2">{title}</Typography>
          {count !== undefined ? <Chip size="small" label={count} /> : null}
        </Stack>
      </AccordionSummary>
      <AccordionDetails>{children}</AccordionDetails>
    </Accordion>
  );
}

/** A list of register entries with its own search. */
function EntryList({ entries, emptyText }: { entries: RecordEntry[]; emptyText: string }) {
  const { t } = useTranslation();
  const { formatDate } = useFormatters();
  const facts = useRecordFacts();
  const tx = t as unknown as (key: string, options?: object) => string;
  const [query, setQuery] = useState("");
  const described = useMemo(
    () =>
      entries.map((entry) => {
        const title = tx(`recordTypes.${entry.type}`, { defaultValue: entry.type });
        const details = facts(entry);
        return { entry, title, details };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, t],
  );
  const shown = described.filter(({ entry, title, details }) => matchesSearch(query, entryText(entry, title, details)));

  if (!entries.length) return <Typography color="text.secondary">{emptyText}</Typography>;
  return (
    <Stack spacing={1.5}>
      {entries.length > 3 ? <SearchField value={query} onChange={setQuery} placeholder={t("animalRecord.searchPlaceholder")} /> : null}
      {query && shown.length === 0 ? <Typography color="text.secondary">{t("search.noResult", { query })}</Typography> : null}
      <Stack component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>
        {shown.map(({ entry, title, details }) => (
          <Box component="li" key={`${entry.type}-${entry.id}`} sx={{ py: 1.5, borderTop: 1, borderColor: "divider" }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 0.25, sm: 2 }}>
              <Typography variant="body2" color="text.secondary" sx={{ minWidth: 96, fontVariantNumeric: "tabular-nums" }}>{formatDate(entry.occurred_on)}</Typography>
              <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                <Typography fontWeight={700}>
                  {title}
                  {entry.author_name ? <Typography component="span" color="text.secondary" fontWeight={400}> · {entry.author_name}</Typography> : null}
                </Typography>
                {details.length ? (
                  <Box component="dl" sx={{ m: 0, mt: 0.5, display: "flex", flexWrap: "wrap", columnGap: 2, rowGap: 0.25 }}>
                    {details.map((fact) => (
                      <Box key={fact.label} sx={{ display: "flex", gap: 0.5, fontSize: "0.9375rem", maxWidth: "100%" }}>
                        <Box component="dt" sx={{ color: "text.secondary", flexShrink: 0 }}>{fact.label} :</Box>
                        <Box component="dd" dir="auto" sx={{ m: 0, fontWeight: 600, unicodeBidi: "isolate", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{fact.value}</Box>
                      </Box>
                    ))}
                  </Box>
                ) : null}
                <ActDocuments documents={entry.documents} />
              </Box>
            </Stack>
          </Box>
        ))}
      </Stack>
    </Stack>
  );
}

/** The animal's register on its page: health and care, production and weight, collar. */
export function AnimalRecordSections({ animal }: { animal: Animal }) {
  const { t } = useTranslation();
  const { formatDate, formatDateTime, enumLabel } = useFormatters();
  const record = useQuery({ queryKey: ["animal-record", animal.id], queryFn: () => getAnimalRecord(animal.id) });
  const milk = useQuery({ queryKey: ["animal-milk", animal.id], queryFn: () => getAnimalMilk(animal.id) });
  const entries = record.data ?? [];
  const health = entries.filter((entry) => HEALTH_TYPES.includes(entry.type));
  const production = entries.filter((entry) => PRODUCTION_TYPES.includes(entry.type));

  // Milk: litres per day, the last fourteen days that have a weighing.
  const milkDays = useMemo(() => {
    const days = new Map<string, number>();
    for (const item of milk.data ?? []) {
      const day = item.produced_at.slice(0, 10);
      days.set(day, (days.get(day) ?? 0) + item.quantity_litres);
    }
    return [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14);
  }, [milk.data]);

  const device = animal.esp32_device;
  const loading = record.isPending ? <Skeleton variant="rounded" height={120} /> : null;
  const failed = record.isError ? <Alert severity="error">{t("animalRecord.loadError")}</Alert> : null;

  return (
    <Stack spacing={1.5}>
      <Typography variant="h5" component="h2">{t("animalRecord.title")}</Typography>
      <Section icon={<LocalHospitalOutlinedIcon color="primary" />} title={t("animalRecord.health")} count={record.data ? health.length : undefined} defaultExpanded>
        {loading}
        {failed}
        {record.data ? <EntryList entries={health} emptyText={t("animalRecord.noHealth")} /> : null}
      </Section>
      <Section icon={<MonitorWeightOutlinedIcon color="primary" />} title={t("animalRecord.production")} count={record.data ? production.length : undefined}>
        <Stack spacing={2}>
          {milkDays.length ? (
            <Box>
              <Typography fontWeight={700} sx={{ mb: 1 }}>{t("animalRecord.milkTitle")}</Typography>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {milkDays.map(([day, litres]) => (
                  <Paper key={day} variant="outlined" sx={{ px: 1.5, py: 1, minWidth: 92 }}>
                    <Typography variant="body2" color="text.secondary">{formatDate(day)}</Typography>
                    <Typography fontWeight={700}>{t("animalRecord.litres", { value: litres.toFixed(1) })}</Typography>
                  </Paper>
                ))}
              </Stack>
            </Box>
          ) : null}
          {loading}
          {failed}
          {record.data ? <EntryList entries={production} emptyText={t("animalRecord.noProduction")} /> : null}
        </Stack>
      </Section>
      <Section icon={<SensorsIcon color="primary" />} title={t("animalRecord.collar")}>
        {device ? (
          <Grid container spacing={1.5}>
            {[
              [t("animalRecord.collarId"), device.device_identifier],
              [t("animalRecord.battery"), device.battery_level == null ? "—" : t("common.percent", { value: device.battery_level })],
              [t("animalRecord.lastContact"), device.last_seen_at ? formatDateTime(device.last_seen_at) : t("common.never")],
              [t("common.status"), enumLabel("deviceStatus", device.status)],
            ].map(([label, value]) => (
              <Grid item xs={6} md={3} key={label}>
                <Paper variant="outlined" sx={{ p: 1.5, height: "100%" }}>
                  <Typography variant="body2" color="text.secondary">{label}</Typography>
                  <Typography fontWeight={700} dir="auto" sx={{ overflowWrap: "anywhere" }}>{value}</Typography>
                </Paper>
              </Grid>
            ))}
          </Grid>
        ) : (
          <Typography color="text.secondary">{t("animalRecord.noCollar")}</Typography>
        )}
      </Section>
    </Stack>
  );
}
