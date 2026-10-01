import { useTranslation } from "react-i18next";

import type { AppNotification } from "../../api/notificationsApi";
import { useFormatters } from "../../i18n/format";

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

/** Title and body of a notification, written in the reader's language from its data. */
export function useNotificationText() {
  const { t } = useTranslation();
  const { formatDate } = useFormatters();
  return (notification: Pick<AppNotification, "kind" | "data">): { title: string; body: string } => {
    const data = notification.data;
    const when = data.due_date ? formatDate(text(data.due_date)) : "";
    const at = data.due_time ? ` ${text(data.due_time).slice(0, 5)}` : "";
    const urgent = data.priority === "URGENT" ? ` · ${t("tasks.urgent")}` : "";
    const comment = data.comment ? ` — « ${text(data.comment)} »` : "";
    const animal = data.animal ? `${text(data.animal)} : ` : "";
    const diagnosis =
      text(data.other_label) || t(`calendar.diagnosis.${text(data.diagnosis)}`, { defaultValue: text(data.diagnosis) });
    const bodies: Record<string, string> = {
      TASK_ASSIGNED: t("notifications.body.task", { title: text(data.title), when: `${when}${at}` }) + urgent,
      TASK_DUE_TODAY: `${text(data.title)}${at}${urgent}`,
      TASK_DONE: `${text(data.by)} : ${text(data.title)}${comment}`,
      TASK_REOPENED: `${text(data.title)}${comment}`,
      VET_DIAGNOSIS: `${animal}${diagnosis} — ${text(data.by)}`,
      VET_TREATMENT: `${animal}${text(data.product)}${data.milk_free_on ? ` · ${t("notifications.body.milkFree", { date: formatDate(text(data.milk_free_on)) })}` : ""}`,
      VET_SCREENING: `${animal}${text(data.disease)} · ${text(data.result)}`,
      VET_VACCINATION: `${animal}${[text(data.vaccine), text(data.disease)].filter(Boolean).join(" · ")} — ${text(data.by)}`,
      VET_DEWORMING: `${animal}${text(data.product)} — ${text(data.by)}`,
      VET_LAB_RESULT: `${animal}${text(data.title)}`,
      VET_VISIT_DONE: `${text(data.by)} : ${text(data.reason)}`,
    };
    if (notification.kind === "CAMERA_PASSAGE") {
      // « Entrée — Étable » / « Personne · Porte nord · caméra fakhry ».
      const entering = data.direction === "entree";
      const zone = text(entering ? data.zone_to : data.zone_from);
      const direction = t(entering ? "notifications.passage.entree" : "notifications.passage.sortie");
      const subject = t(`notifications.passage.subjects.${text(data.subject)}`, { defaultValue: text(data.subject) });
      const camera = data.camera_name ? t("notifications.passage.camera", { name: text(data.camera_name) }) : "";
      return {
        title: zone ? `${direction} — ${zone}` : direction,
        body: [subject, text(data.line_name), camera].filter(Boolean).join(" · "),
      };
    }
    return {
      title: t(`notifications.kinds.${notification.kind}`, { defaultValue: notification.kind }),
      body: bodies[notification.kind] ?? "",
    };
  };
}
