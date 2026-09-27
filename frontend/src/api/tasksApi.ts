import { axiosClient } from "./axiosClient";
import type { FarmDocument } from "../types/documents";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
export type TaskPriority = "NORMAL" | "URGENT";
export type TaskRecurrence = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY";

export type FarmTask = {
  id: string;
  farm_id: string;
  title: string;
  description: string | null;
  due_date: string;
  due_time: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  recurrence: TaskRecurrence;
  overdue: boolean;
  assigned_to: string | null;
  assigned_to_name: string | null;
  assigned_by: string | null;
  assigned_by_name: string | null;
  animals: { id: string; label: string }[];
  started_at: string | null;
  completed_at: string | null;
  completion_comment: string | null;
  completion_document_id: string | null;
  created_at: string;
};

export type AssignablePerson = { id: string; name: string; role: string; phone: string | null };

export type TaskPayload = {
  title: string;
  description?: string | null;
  due_date: string;
  due_time?: string | null;
  priority: TaskPriority;
  recurrence: TaskRecurrence;
  assigned_to: string;
  animal_ids: string[];
};

export async function getTasks(farmId: string, scope: "all" | "mine" | "given"): Promise<FarmTask[]> {
  const { data } = await axiosClient.get<FarmTask[]>(`/farms/${farmId}/tasks`, { params: { scope } });
  return data;
}

export async function getAssignablePeople(farmId: string): Promise<AssignablePerson[]> {
  const { data } = await axiosClient.get<AssignablePerson[]>(`/farms/${farmId}/tasks/assignable`);
  return data;
}

export async function createTask(farmId: string, payload: TaskPayload): Promise<FarmTask> {
  const { data } = await axiosClient.post<FarmTask>(`/farms/${farmId}/tasks`, payload);
  return data;
}

export async function updateTask(taskId: string, payload: Partial<TaskPayload>): Promise<FarmTask> {
  const { data } = await axiosClient.patch<FarmTask>(`/tasks/${taskId}`, payload);
  return data;
}

export async function startTask(taskId: string): Promise<FarmTask> {
  const { data } = await axiosClient.post<FarmTask>(`/tasks/${taskId}/start`);
  return data;
}

export async function finishTask(taskId: string, comment?: string, documentId?: string): Promise<FarmTask> {
  const { data } = await axiosClient.post<FarmTask>(`/tasks/${taskId}/done`, {
    comment: comment || undefined,
    document_id: documentId,
  });
  return data;
}

export async function reopenTask(taskId: string, comment?: string): Promise<FarmTask> {
  const { data } = await axiosClient.post<FarmTask>(`/tasks/${taskId}/reopen`, { comment: comment || undefined });
  return data;
}

export async function deleteTask(taskId: string): Promise<void> {
  await axiosClient.delete(`/tasks/${taskId}`);
}

/** A photo taken when finishing a task, kept with the farm's documents. */
export async function uploadTaskPhoto(farmId: string, photo: File, title: string): Promise<FarmDocument> {
  const form = new FormData();
  form.append("doc_type", "PHOTO");
  form.append("title", title.slice(0, 200));
  form.append("file", photo);
  const { data } = await axiosClient.post<FarmDocument>(`/farms/${farmId}/documents`, form);
  return data;
}
