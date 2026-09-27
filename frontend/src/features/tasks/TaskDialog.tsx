import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { getAnimals } from "../../api/livestockApi";
import {
  createTask,
  getAssignablePeople,
  updateTask,
  type FarmTask,
  type TaskPayload,
  type TaskRecurrence,
} from "../../api/tasksApi";
import { useFormatters } from "../../i18n/format";
import { useApiErrorText } from "./taskHelpers";

type TaskDialogProps = {
  open: boolean;
  farmId: string;
  /** Present when editing; absent when giving a new task. */
  task?: FarmTask | null;
  onClose: () => void;
  /** Called with the saved task (to offer the WhatsApp message). */
  onSaved: (task: FarmTask) => void;
};

const RECURRENCES: TaskRecurrence[] = ["NONE", "DAILY", "WEEKLY", "MONTHLY"];

export function TaskDialog({ open, farmId, task, onClose, onSaved }: TaskDialogProps) {
  const { t } = useTranslation();
  const { todayIsoDate } = useFormatters();
  const errorText = useApiErrorText();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState(todayIsoDate());
  const [dueTime, setDueTime] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [recurrence, setRecurrence] = useState<TaskRecurrence>("NONE");
  const [assignee, setAssignee] = useState("");
  const [animalIds, setAnimalIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? "");
    setDescription(task?.description ?? "");
    setDueDate(task?.due_date ?? todayIsoDate());
    setDueTime(task?.due_time?.slice(0, 5) ?? "");
    setUrgent(task?.priority === "URGENT");
    setRecurrence(task?.recurrence ?? "NONE");
    setAssignee(task?.assigned_to ?? "");
    setAnimalIds(task?.animals.map((animal) => animal.id) ?? []);
    // todayIsoDate is stable enough: only reset when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task]);

  const people = useQuery({
    queryKey: ["tasks", "assignable", farmId],
    queryFn: () => getAssignablePeople(farmId),
    enabled: open && Boolean(farmId),
  });
  const animals = useQuery({ queryKey: ["animals"], queryFn: getAnimals, enabled: open });
  const farmAnimals = (animals.data ?? []).filter((animal) => animal.farm_id === farmId && animal.status === "ACTIVE");
  const animalLabel = (id: string) => {
    const animal = farmAnimals.find((item) => item.id === id);
    const known = task?.animals.find((item) => item.id === id);
    return animal ? [animal.ear_tag, animal.name].filter(Boolean).join(" · ") : known?.label ?? id;
  };
  // Keep the current assignee selectable when editing, even if no longer in the list.
  const options = [...(people.data ?? [])];
  if (task?.assigned_to && !options.some((person) => person.id === task.assigned_to)) {
    options.push({ id: task.assigned_to, name: task.assigned_to_name ?? "—", role: "", phone: null });
  }

  const save = useMutation({
    mutationFn: () => {
      const payload: TaskPayload = {
        title: title.trim(),
        description: description.trim() || null,
        due_date: dueDate,
        due_time: dueTime || null,
        priority: urgent ? "URGENT" : "NORMAL",
        recurrence,
        assigned_to: assignee,
        animal_ids: animalIds,
      };
      return task ? updateTask(task.id, payload) : createTask(farmId, payload);
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["calendar"] });
      onSaved(saved);
    },
  });

  const valid = title.trim().length >= 2 && Boolean(dueDate) && Boolean(assignee);

  return (
    <Dialog open={open} onClose={save.isPending ? undefined : onClose} fullWidth maxWidth="sm">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) save.mutate();
        }}
      >
        <DialogTitle>{task ? t("tasks.editTitle") : t("tasks.newTitle")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {people.data?.length === 0 && !task ? <Alert severity="info">{t("tasks.nobodyToAssign")}</Alert> : null}
            <TextField
              label={t("tasks.fields.title")}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              autoFocus
              inputProps={{ maxLength: 200 }}
            />
            <TextField
              select
              label={t("tasks.fields.assignee")}
              value={assignee}
              onChange={(event) => setAssignee(event.target.value)}
              required
            >
              {options.map((person) => (
                <MenuItem key={person.id} value={person.id}>
                  {person.name}{person.role ? ` — ${t(`enums.role.${person.role}`, { defaultValue: person.role })}` : ""}
                </MenuItem>
              ))}
            </TextField>
            <Stack direction="row" spacing={2}>
              <TextField
                type="date"
                label={t("tasks.fields.dueDate")}
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                required
                InputLabelProps={{ shrink: true }}
                sx={{ flex: 1 }}
              />
              <TextField
                type="time"
                label={t("tasks.fields.dueTime")}
                value={dueTime}
                onChange={(event) => setDueTime(event.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={{ flex: 1 }}
              />
            </Stack>
            <TextField
              select
              label={t("tasks.fields.recurrence")}
              value={recurrence}
              onChange={(event) => setRecurrence(event.target.value as TaskRecurrence)}
            >
              {RECURRENCES.map((value) => (
                <MenuItem key={value} value={value}>{t(`tasks.recurrence.${value}`)}</MenuItem>
              ))}
            </TextField>
            <FormControlLabel
              control={<Checkbox checked={urgent} onChange={(event) => setUrgent(event.target.checked)} />}
              label={t("tasks.fields.urgent")}
              sx={{ minHeight: 44 }}
            />
            <Autocomplete
              multiple
              options={farmAnimals.map((animal) => animal.id)}
              value={animalIds}
              onChange={(_, value) => setAnimalIds(value)}
              getOptionLabel={animalLabel}
              loading={animals.isPending}
              noOptionsText={t("tasks.noAnimals")}
              renderInput={(params) => <TextField {...params} label={t("tasks.fields.animals")} />}
            />
            <TextField
              label={t("tasks.fields.description")}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              multiline
              minRows={2}
              inputProps={{ maxLength: 4000 }}
            />
            {save.isError ? <Alert severity="error">{errorText(save.error)}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} disabled={save.isPending}>{t("tasks.cancel")}</Button>
          <Button type="submit" variant="contained" disabled={!valid || save.isPending}>
            {task ? t("tasks.save") : t("tasks.give")}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
