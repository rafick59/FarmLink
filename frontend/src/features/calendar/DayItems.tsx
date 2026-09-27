import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Box, Chip, Link, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import type { CalendarItem } from "../../api/calendarApi";
import { useFormatters } from "../../i18n/format";
import { ActDocuments } from "./ActDocuments";
import { auditKey } from "./calendarModel";
import { RoleBadge } from "./RoleBadge";

const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Tunis" });

function text(value: unknown): string {
  return value === null || value === undefined || value === "" ? "" : String(value);
}

type Fact = { label: string; value: string };

/** Every detail of a veterinary act, shown on its line for the owner and the manager. */
function useActFacts() {
  const { t } = useTranslation();
  const { formatDate } = useFormatters();
  const tx = t as unknown as (key: string, options?: object) => string;
  return (item: CalendarItem): Fact[] => {
    const data = item.data;
    const fact = (key: string, value: unknown): Fact | null => (text(value) ? { label: tx(`vetAct.fields.${key}`), value: text(value) } : null);
    const day = (key: string, value: unknown) => (text(value) ? fact(key, formatDate(text(value))) : null);
    const facts: Record<string, (Fact | null)[]> = {
      VACCINATION: [fact("disease", data.disease), fact("dose", data.dose), fact("batch_number", data.batch_number), day("booster_due_on", data.booster_due_on)],
      DEWORMING: [fact("dose", data.dose), day("next_due_on", data.next_due_on)],
      TREATMENT: [
        fact("route", data.route ? tx(`vetAct.routes.${text(data.route)}`) : ""),
        fact("dose", data.dose),
        day("end_date", data.end_date),
        fact("milk_withdrawal_days", data.milk_withdrawal_days),
        fact("meat_withdrawal_days", data.meat_withdrawal_days),
      ],
      DIAGNOSIS: [fact("severity", data.severity ? tx(`vetAct.severity.${text(data.severity)}`) : "")],
      SCREENING: [fact("result", data.result ? tx(`vetAct.results.${text(data.result)}`) : ""), fact("sample_type", data.sample_type), fact("laboratory", data.laboratory)],
      VISIT: [fact("animalsSeen", Array.isArray(data.animal_labels) ? data.animal_labels.join(", ") : "")],
    };
    return (facts[item.type] ?? []).filter((value): value is Fact => value !== null);
  };
}

/** One readable line per item: the action and its key detail, in the user's language. */
function useDescribe() {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  return (item: CalendarItem): { title: string; detail: string } => {
    const data = item.data;
    const title = item.type === "AUDIT"
      ? t(`calendar.audit.${auditKey(data.action)}`, { defaultValue: t("calendar.types.AUDIT") })
      : t(`calendar.types.${item.type}`, { defaultValue: item.type });
    const details: Record<string, string> = {
      DIAGNOSIS: text(data.other_label) || t(`calendar.diagnosis.${text(data.diagnosis)}`, { defaultValue: text(data.diagnosis) }),
      TREATMENT: `${text(data.product)} · ${data.verified ? t("calendar.prescribed") : t("calendar.noted")}`,
      VACCINATION: text(data.vaccine),
      DEWORMING: text(data.product),
      SCREENING: text(data.disease),
      MASTITIS: [text(data.quarter), data.cmt_score ? `CMT ${text(data.cmt_score)}` : ""].filter(Boolean).join(" · "),
      LAMENESS: data.score ? `${t("calendar.score")} ${text(data.score)}/5` : "",
      CLINICAL_EXAM: data.temperature_c ? `${text(data.temperature_c)} °C` : "",
      REPRODUCTION: [enumLabel("reproductionEvent", text(data.event_type)), text(data.outcome)].filter(Boolean).join(" · "),
      MILK: t("calendar.milkSummary", { count: Number(data.count ?? 0), litres: text(data.litres) }),
      MOVEMENT: [enumLabel("movementType", text(data.movement_type)), text(data.cause)].filter(Boolean).join(" · "),
      DOCUMENT: `${text(data.title)}${data.deleted ? ` · ${t("calendar.deleted")}` : ""}`,
      VISIT: text(data.reason),
      VISIT_PLANNED: text(data.reason),
      WATCH: text(data.reason),
      WATCH_END: text(data.reason),
      ALERT_CLOSED: text(data.alert_type),
      ALERT_FEEDBACK: data.feedback === "FALSE_ALARM" ? t("calendar.falseAlarm") : t("calendar.trueAlert"),
      BIRTH: text(data.ear_tag),
      ANIMAL_ADDED: text(data.ear_tag),
      MILK_RELEASE: text(data.product),
      MEAT_RELEASE: text(data.product),
      VACCINE_BOOSTER: text(data.vaccine),
      DEWORMING_DUE: text(data.product),
      TASK_DUE: [text(data.title), data.due_time ? text(data.due_time) : "", data.priority === "URGENT" ? t("tasks.urgent") : ""].filter(Boolean).join(" · "),
      TASK_DONE: [text(data.title), text(data.comment)].filter(Boolean).join(" · "),
      AUDIT: [text(data.member), text(data.animal), text(data.title), text(data.number)].filter(Boolean).join(" · "),
    };
    return { title, detail: details[item.type] ?? "" };
  };
}

const data = (item: CalendarItem) => item.data;
const ACT_TYPES = new Set(["DIAGNOSIS", "TREATMENT", "VACCINATION", "DEWORMING", "SCREENING", "VISIT"]);

/** The lines of a day (calendar) or of a list of acts (withDate: the date instead of the hour). */
export function DayItems({ items, withDate = false, emptyText }: { items: CalendarItem[]; withDate?: boolean; emptyText?: string }) {
  const { t } = useTranslation();
  const describe = useDescribe();
  const actFacts = useActFacts();
  const { formatDate } = useFormatters();
  if (items.length === 0) return <Typography color="text.secondary">{emptyText ?? t("calendar.nothingThisDay")}</Typography>;
  return (
    <Stack component="ul" spacing={0} sx={{ listStyle: "none", p: 0, m: 0 }}>
      {items.map((item) => {
        const { title, detail } = describe(item);
        const facts = item.kind === "done" ? actFacts(item) : [];
        const notes = item.kind === "done" && ACT_TYPES.has(item.type) ? text(item.data.notes) : "";
        // One short line: what, on whom, its details in a single sentence, a paperclip.
        const summary = [detail, ...facts.map((entry) => `${entry.label} : ${entry.value}`), notes].filter(Boolean).join(" · ");
        const when = withDate ? formatDate(item.day) : item.at ? TIME.format(new Date(item.at)) : "";
        return (
          <Stack
            component="li"
            key={item.id}
            direction="row"
            spacing={1.5}
            alignItems="center"
            sx={{ py: 1, borderTop: 1, borderColor: "divider" }}
          >
            <Typography variant="body2" color="text.secondary" sx={{ minWidth: withDate ? 84 : 44, flexShrink: 0, fontVariantNumeric: "tabular-nums" }} dir="ltr">
              {when}
            </Typography>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                {item.kind === "todo" ? (
                  <Chip size="small" icon={item.overdue ? <WarningAmberIcon /> : <EventOutlinedIcon />} color={item.overdue ? "warning" : "default"} label={item.overdue ? t("calendar.overdue") : t("calendar.todo")} />
                ) : null}
                <Typography fontWeight={700}>{title}</Typography>
                {item.animal_id && item.animal_label ? (
                  <Link component={RouterLink} to={`/animals/${item.animal_id}`} underline="hover" sx={{ fontWeight: 600 }}>
                    {item.animal_label}
                  </Link>
                ) : null}
                {data(item).task_id ? (
                  <Link component={RouterLink} to={`/tasks?task=${text(data(item).task_id)}`} underline="hover" variant="body2" sx={{ display: "inline-flex", alignItems: "center", minHeight: 32 }}>
                    {t("tasks.open")}
                  </Link>
                ) : null}
              </Stack>
              {summary ? (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  dir="auto"
                  title={summary}
                  sx={{ overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
                >
                  {summary}
                </Typography>
              ) : null}
              {item.actor_name ? (
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.25, display: { xs: "flex", sm: "none" } }}>
                  <Typography variant="caption">{item.actor_name}</Typography>
                  <RoleBadge role={item.actor_role} />
                </Stack>
              ) : null}
            </Box>
            <ActDocuments documents={item.documents ?? []} />
            {item.actor_name ? (
              <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0, display: { xs: "none", sm: "flex" } }}>
                <Typography variant="body2">{item.actor_name}</Typography>
                <RoleBadge role={item.actor_role} />
              </Stack>
            ) : null}
          </Stack>
        );
      })}
    </Stack>
  );
}
