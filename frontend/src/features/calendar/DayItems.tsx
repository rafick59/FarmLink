import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Box, Chip, Link, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import type { CalendarItem } from "../../api/calendarApi";
import { useFormatters } from "../../i18n/format";
import { auditKey } from "./calendarModel";
import { RoleBadge } from "./RoleBadge";

const TIME = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Tunis" });

function text(value: unknown): string {
  return value === null || value === undefined || value === "" ? "" : String(value);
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
      VACCINATION: [text(data.vaccine), text(data.disease)].filter(Boolean).join(" · "),
      DEWORMING: text(data.product),
      SCREENING: [text(data.disease), text(data.result)].filter(Boolean).join(" · "),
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

export function DayItems({ items }: { items: CalendarItem[] }) {
  const { t } = useTranslation();
  const describe = useDescribe();
  if (items.length === 0) return <Typography color="text.secondary">{t("calendar.nothingThisDay")}</Typography>;
  return (
    <Stack component="ul" spacing={0} sx={{ listStyle: "none", p: 0, m: 0 }}>
      {items.map((item) => {
        const { title, detail } = describe(item);
        return (
          <Stack
            component="li"
            key={item.id}
            direction={{ xs: "column", sm: "row" }}
            spacing={{ xs: 0.5, sm: 1.5 }}
            alignItems={{ sm: "center" }}
            sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}
          >
            <Typography variant="body2" color="text.secondary" sx={{ minWidth: 48, fontVariantNumeric: "tabular-nums" }} dir="ltr">
              {item.at ? TIME.format(new Date(item.at)) : "—"}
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
              </Stack>
              {detail ? <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{detail}</Typography> : null}
              {data(item).task_id ? (
                <Link component={RouterLink} to={`/tasks?task=${text(data(item).task_id)}`} underline="hover" variant="body2" sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
                  {t("tasks.open")}
                </Link>
              ) : null}
            </Box>
            {item.actor_name ? (
              <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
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
