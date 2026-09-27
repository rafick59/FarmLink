import { axiosClient } from "./axiosClient";

export type MyFarm = {
  farm_id: string;
  name: string;
  code: string;
  role_name: string;
  open_alerts: number;
  critical_alerts: number;
};

export type CalendarDocument = {
  id: string;
  number: string;
  title: string;
  doc_type: string;
  mime_type: string;
  has_thumbnail: boolean;
};

export type CalendarItem = {
  id: string;
  kind: "done" | "todo";
  type: string;
  day: string; // YYYY-MM-DD, farm day
  at: string | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  animal_id: string | null;
  animal_label: string | null;
  overdue: boolean;
  data: Record<string, unknown>;
  /** Documents attached to the act (photos, prescriptions, results…). */
  documents?: CalendarDocument[];
};

export type CalendarPerson = { id: string; name: string; role: string | null };

export type FarmCalendar = {
  start: string;
  end: string;
  scope: "all" | "health" | "own";
  people: CalendarPerson[];
  items: CalendarItem[];
};

export async function getMyFarms(): Promise<MyFarm[]> {
  const { data } = await axiosClient.get<MyFarm[]>("/me/farms");
  return data;
}

export async function getFarmCalendar(
  farmId: string,
  start: string,
  end: string,
  filters: { actor_id?: string; role?: string; kind?: "done" | "todo"; types?: string[] } = {},
): Promise<FarmCalendar> {
  const { data } = await axiosClient.get<FarmCalendar>(`/farms/${farmId}/calendar`, {
    params: { start, end, ...filters },
    // types=A&types=B, as the API expects.
    paramsSerializer: { indexes: null },
  });
  return data;
}
