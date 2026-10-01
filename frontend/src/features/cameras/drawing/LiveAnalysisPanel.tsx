import LoginIcon from "@mui/icons-material/Login";
import LogoutIcon from "@mui/icons-material/Logout";
import { Alert, Box, Chip, CircularProgress, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import type { Passages } from "../../../api/camerasApi";
import { useFormatters } from "../../../i18n/format";
import type { AnalysisState } from "./useLiveAnalysis";

function Counter({ label, value, tone }: { label: string; value: number; tone: "success" | "warning" | "info" }) {
  return (
    <Box sx={{ flex: 1, p: 1.25, borderRadius: 1.5, border: 1, borderColor: `${tone}.main`, textAlign: "center" }}>
      <Typography variant="h5" component="p" fontWeight={800} color={`${tone}.main`}>{value}</Typography>
      <Typography variant="body2">{label}</Typography>
    </Box>
  );
}

/** « Vérifier en direct »: today's counts and passages, as the processor finds them. */
export function LiveAnalysisPanel({ analysing, state, inferenceMs, seenCount, passages, loading }: {
  analysing: boolean;
  state: AnalysisState;
  inferenceMs: number | null;
  seenCount: number;
  passages: Passages | undefined;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const { formatTime } = useFormatters();
  const totals = passages?.totals ?? { entrees: 0, sorties: 0, presents: 0 };
  return (
    <Stack spacing={1.25}>
      <Typography variant="subtitle1" fontWeight={700}>{t("cameras.drawing.analysis.title")}</Typography>
      {!analysing ? <Alert severity="info">{t("cameras.drawing.analysis.needAnalysis")}</Alert> : null}
      {analysing && state === "unavailable" ? <Alert severity="warning">{t("cameras.drawing.analysis.unavailable")}</Alert> : null}
      {analysing && state === "on" ? (
        <Typography variant="body2" color="text.secondary">
          {inferenceMs === null ? t("cameras.drawing.analysis.waiting") : t("cameras.drawing.analysis.seen", { count: seenCount, ms: Math.round(inferenceMs) })}
        </Typography>
      ) : null}
      <Stack direction="row" spacing={1}>
        <Counter label={t("cameras.drawing.analysis.entrees")} value={totals.entrees} tone="success" />
        <Counter label={t("cameras.drawing.analysis.sorties")} value={totals.sorties} tone="warning" />
        <Counter label={t("cameras.drawing.analysis.presents")} value={totals.presents} tone="info" />
      </Stack>
      <Typography variant="body2" color="text.secondary">{t("cameras.drawing.analysis.sinceMidnight")}</Typography>
      {loading ? <CircularProgress size={20} /> : null}
      {passages && passages.events.length === 0 ? <Typography variant="body2" color="text.secondary">{t("cameras.drawing.analysis.empty")}</Typography> : null}
      {passages && passages.events.length > 0 ? (
        <Table size="small" aria-label={t("cameras.drawing.analysis.tableLabel")}>
          <TableHead>
            <TableRow>
              <TableCell>{t("cameras.drawing.analysis.time")}</TableCell>
              <TableCell>{t("cameras.drawing.analysis.direction")}</TableCell>
              <TableCell>{t("cameras.drawing.analysis.kind")}</TableCell>
              <TableCell>{t("cameras.drawing.analysis.line")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {passages.events.slice(0, 30).map((passage) => (
              <TableRow key={passage.id}>
                <TableCell sx={{ whiteSpace: "nowrap" }}>{formatTime(passage.occurred_at)}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    color={passage.direction === "entree" ? "success" : "warning"}
                    icon={passage.direction === "entree" ? <LoginIcon /> : <LogoutIcon />}
                    label={t(`cameras.drawing.analysis.${passage.direction}`)}
                  />
                </TableCell>
                <TableCell>{t(`cameras.drawing.seen.${passage.kind}`)}</TableCell>
                <TableCell>{passage.line_name}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </Stack>
  );
}
