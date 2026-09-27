import axios from "axios";
import { useTranslation } from "react-i18next";

import type { FarmTask } from "../../api/tasksApi";
import type { User } from "../../types/auth";
import { isAdministrator } from "../authentication/access";

/** Roles that give or receive tasks (a veterinarian or a read-only account never do). */
export const TASK_ROLES = ["SYSTEM_ADMIN", "FARM_OWNER", "FARM_MANAGER", "FARM_WORKER"] as const;

export function usesTasks(user: User | null | undefined): boolean {
  return isAdministrator(user) || Boolean(user?.roles.some((role) => (TASK_ROLES as readonly string[]).includes(role.name)));
}

/** Who gave the task, the owner and the administrator change, reopen or delete it. */
export function canManageTask(task: FarmTask, user: User | null | undefined, farmRole: string | undefined): boolean {
  if (!user) return false;
  return isAdministrator(user) || farmRole === "FARM_OWNER" || farmRole === "SYSTEM_ADMIN" || task.assigned_by === user.id;
}

/** Only the person the task was given to starts it and marks it done. */
export function isMyTask(task: FarmTask, user: User | null | undefined): boolean {
  return Boolean(user && task.assigned_to === user.id);
}

/** WhatsApp link with the task already written (no internet needed to prepare it). */
export function whatsappLink(phone: string | null | undefined, message: string): string {
  const digits = (phone ?? "").replace(/[^\d]/g, "");
  const base = digits ? `https://wa.me/${digits}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(message)}`;
}

/** Message explaining why a task action failed, in the user's language. */
export function useApiErrorText() {
  const { t } = useTranslation();
  return (error: unknown): string => {
    if (axios.isAxiosError(error)) {
      if (!error.response) return t("tasks.errors.network");
      if (error.response.status === 403) return t("tasks.errors.forbidden");
      if (error.response.status === 404) return t("tasks.errors.notFound");
      if (error.response.status === 409 || error.response.status === 422) return t("tasks.errors.invalid");
    }
    return t("tasks.errors.generic");
  };
}
