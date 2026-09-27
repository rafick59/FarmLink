import AddTaskIcon from "@mui/icons-material/AddTask";
import ChecklistOutlinedIcon from "@mui/icons-material/ChecklistOutlined";
import WifiOffIcon from "@mui/icons-material/WifiOff";
import {
  Alert,
  Box,
  Button,
  Container,
  MenuItem,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { getMyFarms } from "../api/calendarApi";
import { deleteTask, getAssignablePeople, getTasks, startTask, type FarmTask } from "../api/tasksApi";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useOnline } from "../features/documents/documentHelpers";
import { FinishTaskDialog } from "../features/tasks/FinishTaskDialog";
import { TaskCard } from "../features/tasks/TaskCard";
import { TaskDialog } from "../features/tasks/TaskDialog";
import { TASK_ROLES, canManageTask, isMyTask, useApiErrorText, whatsappLink } from "../features/tasks/taskHelpers";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";
import { SearchField } from "../features/search/SearchField";
import { matchesSearch } from "../features/search/searchText";

type Scope = "mine" | "given" | "all";
type Show = "open" | "done";

export function TasksPage() {
  const { t } = useTranslation();
  const { formatDate } = useFormatters();
  const user = useAuthStore((state) => state.user);
  const online = useOnline();
  const errorText = useApiErrorText();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const highlightId = params.get("task");

  const [farmId, setFarmId] = useState("");
  const [scope, setScope] = useState<Scope>("mine");
  const [show, setShow] = useState<Show>("open");
  const [editing, setEditing] = useState<FarmTask | null | undefined>(undefined); // undefined = closed, null = new
  const [finishing, setFinishing] = useState<FarmTask | null>(null);
  const [reopening, setReopening] = useState<FarmTask | null>(null);
  const [removing, setRemoving] = useState<FarmTask | null>(null);
  const [sent, setSent] = useState<FarmTask | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);

  const farms = useQuery({ queryKey: ["me", "farms"], queryFn: getMyFarms });
  const taskFarms = (farms.data ?? []).filter((farm) => (TASK_ROLES as readonly string[]).includes(farm.role_name));
  useEffect(() => {
    if (!farmId && taskFarms.length) setFarmId(taskFarms[0].farm_id);
  }, [farmId, taskFarms]);
  const farmRole = taskFarms.find((farm) => farm.farm_id === farmId)?.role_name;

  // A link to one task (notification, calendar) shows every task so it is found.
  useEffect(() => {
    if (highlightId) setScope("all");
  }, [highlightId]);

  const tasks = useQuery({
    queryKey: ["tasks", farmId, scope],
    queryFn: () => getTasks(farmId, scope),
    enabled: Boolean(farmId),
  });
  const people = useQuery({
    queryKey: ["tasks", "assignable", farmId],
    queryFn: () => getAssignablePeople(farmId),
    enabled: Boolean(farmId),
  });
  const canGive = (people.data?.length ?? 0) > 0;

  const highlighted = tasks.data?.find((task) => task.id === highlightId);
  useEffect(() => {
    if (highlighted) setShow(highlighted.status === "DONE" ? "done" : "open");
  }, [highlighted]);
  useEffect(() => {
    if (highlighted) highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlighted, show]);

  const [query, setQuery] = useState("");
  const visible = useMemo(
    () =>
      (tasks.data ?? []).filter(
        (task) =>
          (show === "done" ? task.status === "DONE" : task.status !== "DONE") &&
          matchesSearch(query, [
            task.title,
            task.description,
            task.assigned_to_name,
            task.assigned_by_name,
            task.completion_comment,
            ...task.animals.map((animal) => animal.label),
          ]),
      ),
    [tasks.data, show, query],
  );

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["calendar"] });
  };
  const start = useMutation({ mutationFn: startTask, onSuccess: refresh });
  const remove = useMutation({
    mutationFn: deleteTask,
    onSuccess: () => {
      setRemoving(null);
      refresh();
    },
  });

  const whatsappFor = (task: FarmTask) => {
    const phone = people.data?.find((person) => person.id === task.assigned_to)?.phone;
    const when = `${formatDate(task.due_date)}${task.due_time ? ` ${task.due_time.slice(0, 5)}` : ""}`;
    const message = t("tasks.whatsappMessage", { title: task.title, when, from: user?.full_name ?? "" });
    return whatsappLink(phone, message);
  };

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Stack spacing={2.5}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="space-between" alignItems={{ sm: "center" }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <ChecklistOutlinedIcon color="primary" />
              <Typography variant="h4" component="h1">{t("tasks.title")}</Typography>
            </Stack>
            <Typography color="text.secondary" sx={{ mt: 1 }}>{t("tasks.subtitle")}</Typography>
          </Box>
          {canGive ? (
            <Button variant="contained" startIcon={<AddTaskIcon />} onClick={() => setEditing(null)} sx={{ minHeight: 48, flexShrink: 0 }}>
              {t("tasks.give")}
            </Button>
          ) : null}
        </Stack>

        {!online ? <Alert severity="info" icon={<WifiOffIcon />}>{t("tasks.offline")}</Alert> : null}
        {farms.isSuccess && taskFarms.length === 0 ? <Alert severity="info">{t("tasks.noFarm")}</Alert> : null}

        <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems={{ md: "center" }}>
          {taskFarms.length > 1 ? (
            <TextField select label={t("common.farm")} value={farmId} onChange={(event) => setFarmId(event.target.value)} sx={{ minWidth: 220 }}>
              {taskFarms.map((farm) => <MenuItem key={farm.farm_id} value={farm.farm_id}>{farm.name}</MenuItem>)}
            </TextField>
          ) : null}
          <ToggleButtonGroup
            exclusive
            value={scope}
            onChange={(_, value: Scope | null) => {
              if (!value) return;
              setScope(value);
              if (highlightId) setParams({}, { replace: true });
            }}
            aria-label={t("tasks.scopeLabel")}
            sx={{ flexWrap: "wrap" }}
          >
            {(["mine", "given", "all"] as Scope[]).map((value) => (
              <ToggleButton key={value} value={value} sx={{ minHeight: 44, px: 2 }}>{t(`tasks.scope.${value}`)}</ToggleButton>
            ))}
          </ToggleButtonGroup>
          <ToggleButtonGroup exclusive value={show} onChange={(_, value: Show | null) => value && setShow(value)} aria-label={t("tasks.showLabel")}>
            <ToggleButton value="open" sx={{ minHeight: 44, px: 2 }}>{t("tasks.show.open")}</ToggleButton>
            <ToggleButton value="done" sx={{ minHeight: 44, px: 2 }}>{t("tasks.show.done")}</ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        {tasks.data?.length || query ? <SearchField value={query} onChange={setQuery} placeholder={t("tasks.searchPlaceholder")} /> : null}

        {tasks.isPending && farmId ? (
          <Stack spacing={2}>{[0, 1, 2].map((index) => <Skeleton key={index} variant="rounded" height={140} />)}</Stack>
        ) : null}
        {tasks.isError ? (
          <Alert severity="error" action={<Button color="inherit" onClick={() => void tasks.refetch()}>{t("tasks.retry")}</Button>}>
            {t("tasks.loadError")}
          </Alert>
        ) : null}
        {start.isError ? <Alert severity="error">{errorText(start.error)}</Alert> : null}
        {tasks.isSuccess && visible.length === 0 ? (
          <Box sx={{ py: 6, textAlign: "center" }}>
            <ChecklistOutlinedIcon sx={{ fontSize: 48, color: "text.secondary" }} />
            <Typography color="text.secondary" sx={{ mt: 1 }}>{query ? t("search.noResult", { query }) : show === "done" ? t("tasks.emptyDone") : t("tasks.empty")}</Typography>
          </Box>
        ) : null}

        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
          {visible.map((task) => (
            <TaskCard
              key={task.id}
              ref={task.id === highlightId ? highlightRef : undefined}
              task={task}
              highlighted={task.id === highlightId}
              canManage={canManageTask(task, user, farmRole)}
              isMine={isMyTask(task, user)}
              onStart={() => start.mutate(task.id)}
              onDone={() => setFinishing(task)}
              onReopen={() => setReopening(task)}
              onEdit={() => setEditing(task)}
              onDelete={() => setRemoving(task)}
              onWhatsapp={() => window.open(whatsappFor(task), "_blank", "noopener")}
            />
          ))}
        </Box>
      </Stack>

      <TaskDialog
        open={editing !== undefined}
        farmId={farmId}
        task={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(task) => {
          const isNew = editing === null;
          setEditing(undefined);
          if (isNew) setSent(task);
        }}
      />
      <FinishTaskDialog mode="done" task={finishing} onClose={() => setFinishing(null)} />
      <FinishTaskDialog mode="reopen" task={reopening} onClose={() => setReopening(null)} />
      <ConfirmDialog
        open={Boolean(removing)}
        title={t("tasks.deleteTitle")}
        message={t("tasks.deleteMessage", { title: removing?.title ?? "" })}
        confirmLabel={t("tasks.delete")}
        cancelLabel={t("tasks.cancel")}
        destructive
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id)}
        onClose={() => setRemoving(null)}
      />
      <Snackbar open={Boolean(sent)} autoHideDuration={15000} onClose={() => setSent(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        {sent ? (
          <Alert
            severity="success"
            onClose={() => setSent(null)}
            action={
              <Button color="inherit" size="small" href={whatsappFor(sent)} target="_blank" rel="noopener" onClick={() => setSent(null)}>
                {t("tasks.whatsapp")}
              </Button>
            }
          >
            {t("tasks.given", { name: sent.assigned_to_name ?? "" })}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Container>
  );
}
