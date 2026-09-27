import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import EventRepeatOutlinedIcon from "@mui/icons-material/EventRepeatOutlined";
import HourglassTopOutlinedIcon from "@mui/icons-material/HourglassTopOutlined";
import PriorityHighIcon from "@mui/icons-material/PriorityHigh";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Box, Button, Chip, Link, Paper, Stack, Typography } from "@mui/material";
import { forwardRef } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { fetchDocumentBlob } from "../../api/documentsApi";
import type { FarmTask } from "../../api/tasksApi";
import { useFormatters } from "../../i18n/format";

type TaskCardProps = {
  task: FarmTask;
  highlighted: boolean;
  canManage: boolean;
  isMine: boolean;
  onStart: () => void;
  onDone: () => void;
  onReopen: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onWhatsapp: () => void;
};

const STATUS_ICON = {
  TODO: <RadioButtonUncheckedIcon />,
  IN_PROGRESS: <HourglassTopOutlinedIcon />,
  DONE: <CheckCircleOutlineIcon />,
};
/** The photo is protected: fetched with the session, then shown in a new tab. */
async function openPhoto(documentId: string) {
  const tab = window.open("", "_blank");
  const url = URL.createObjectURL(await fetchDocumentBlob(documentId, "file"));
  if (tab) tab.location.href = url;
  else window.location.href = url;
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const STATUS_COLOR = { TODO: "default", IN_PROGRESS: "info", DONE: "success" } as const;

export const TaskCard = forwardRef<HTMLDivElement, TaskCardProps>(function TaskCard(
  { task, highlighted, canManage, isMine, onStart, onDone, onReopen, onEdit, onDelete, onWhatsapp },
  ref,
) {
  const { t } = useTranslation();
  const { formatDate, formatDateTime } = useFormatters();
  const done = task.status === "DONE";
  return (
    <Paper
      ref={ref}
      variant="outlined"
      sx={{
        p: 2,
        borderWidth: highlighted ? 3 : 1,
        borderColor: highlighted ? "primary.main" : task.overdue ? "warning.main" : "divider",
        opacity: done ? 0.85 : 1,
      }}
    >
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
          <Chip size="small" icon={STATUS_ICON[task.status]} color={STATUS_COLOR[task.status]} label={t(`tasks.status.${task.status}`)} />
          {task.overdue ? <Chip size="small" icon={<WarningAmberIcon />} color="warning" label={t("tasks.overdue")} /> : null}
          {task.priority === "URGENT" ? <Chip size="small" icon={<PriorityHighIcon />} color="error" label={t("tasks.urgent")} /> : null}
          {task.recurrence !== "NONE" ? (
            <Chip size="small" variant="outlined" icon={<EventRepeatOutlinedIcon />} label={t(`tasks.recurrence.${task.recurrence}`)} />
          ) : null}
        </Stack>
        <Typography variant="h6" component="h3" sx={{ overflowWrap: "anywhere" }}>{task.title}</Typography>
        <Typography color="text.secondary">
          {t("tasks.due", { date: formatDate(task.due_date) })}
          {task.due_time ? <span dir="ltr"> {task.due_time.slice(0, 5)}</span> : null}
        </Typography>
        <Typography variant="body2">
          {t("tasks.fromTo", { from: task.assigned_by_name ?? "—", to: task.assigned_to_name ?? "—" })}
        </Typography>
        {task.description ? <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{task.description}</Typography> : null}
        {task.animals.length ? (
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            {task.animals.map((animal) => (
              <Link key={animal.id} component={RouterLink} to={`/records/${animal.id}`} underline="hover" sx={{ fontWeight: 600, minHeight: 32, display: "inline-flex", alignItems: "center" }}>
                {animal.label}
              </Link>
            ))}
          </Stack>
        ) : null}
        {done ? (
          <Box sx={{ bgcolor: "action.hover", borderRadius: 1, p: 1.5 }}>
            <Typography variant="body2" fontWeight={700}>
              {t("tasks.doneAt", { when: task.completed_at ? formatDateTime(task.completed_at) : "—" })}
            </Typography>
            {task.completion_comment ? <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{task.completion_comment}</Typography> : null}
            {task.completion_document_id ? (
              <Button size="small" onClick={() => void openPhoto(task.completion_document_id as string)} sx={{ minHeight: 44, px: 0 }}>
                {t("tasks.seePhoto")}
              </Button>
            ) : null}
          </Box>
        ) : null}
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ pt: 0.5 }}>
          {isMine && task.status === "TODO" ? <Button variant="outlined" onClick={onStart} sx={{ minHeight: 44 }}>{t("tasks.start")}</Button> : null}
          {isMine && !done ? <Button variant="contained" color="success" onClick={onDone} sx={{ minHeight: 44 }}>{t("tasks.markDone")}</Button> : null}
          {canManage && task.status !== "TODO" ? <Button onClick={onReopen} sx={{ minHeight: 44 }}>{t("tasks.reopen")}</Button> : null}
          {canManage && !done ? <Button onClick={onEdit} sx={{ minHeight: 44 }}>{t("tasks.edit")}</Button> : null}
          {canManage && !done ? <Button onClick={onWhatsapp} sx={{ minHeight: 44 }}>{t("tasks.whatsapp")}</Button> : null}
          {canManage ? <Button color="error" onClick={onDelete} sx={{ minHeight: 44 }}>{t("tasks.delete")}</Button> : null}
        </Stack>
      </Stack>
    </Paper>
  );
});
