import type { CalendarItem } from "../../api/calendarApi";

/** Groups offered by the « type » filter, mapped to the API's item types. */
export const TYPE_GROUPS = {
  health: ["DIAGNOSIS", "TREATMENT", "VACCINATION", "DEWORMING", "SCREENING", "CLINICAL_EXAM", "MASTITIS", "LAMENESS", "WATCH", "VISIT"],
  reproduction: ["REPRODUCTION", "BIRTH", "CALVING_EXPECTED"],
  milk: ["MILK", "MILK_RELEASE", "MEAT_RELEASE"],
  herd: ["MOVEMENT", "ANIMAL_ADDED"],
  tasks: ["TASK_DUE", "TASK_DONE"],
  documents: ["DOCUMENT"],
  alerts: ["ALERT_CLOSED", "ALERT_FEEDBACK"],
  changes: ["AUDIT"],
  planned: ["VISIT_PLANNED", "VACCINE_BOOSTER", "DEWORMING_DUE", "WATCH_END"],
} as const;
export type TypeGroup = keyof typeof TYPE_GROUPS;

/** Month as "YYYY-MM"; days as "YYYY-MM-DD" (the farm's days, no time zone arithmetic). */
export function monthOf(isoDay: string): string {
  return isoDay.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthIndex] = month.split("-").map(Number);
  const moved = new Date(Date.UTC(year, monthIndex - 1 + delta, 1));
  return `${moved.getUTCFullYear()}-${String(moved.getUTCMonth() + 1).padStart(2, "0")}`;
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** First and last day of the month. */
export function monthRange(month: string): { start: string; end: string } {
  const [year, monthIndex] = month.split("-").map(Number);
  return {
    start: isoDay(new Date(Date.UTC(year, monthIndex - 1, 1))),
    end: isoDay(new Date(Date.UTC(year, monthIndex, 0))),
  };
}

/**
 * Weeks of the month grid, Monday first; days outside the month are null.
 * Each week always has 7 cells.
 */
export function monthGrid(month: string): (string | null)[][] {
  const { start, end } = monthRange(month);
  const first = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`).getUTCDate();
  const leading = (first.getUTCDay() + 6) % 7; // Monday = 0
  const cells: (string | null)[] = Array.from({ length: leading }, () => null);
  for (let day = 1; day <= last; day += 1) {
    cells.push(`${month}-${String(day).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  return weeks;
}

export type DaySummary = {
  items: CalendarItem[];
  doneByRole: Record<string, number>;
  todo: number;
  overdue: number;
};

/** Items grouped by day, with the counts shown in each grid cell. */
export function summariseByDay(items: CalendarItem[]): Map<string, DaySummary> {
  const days = new Map<string, DaySummary>();
  for (const item of items) {
    const summary = days.get(item.day) ?? { items: [], doneByRole: {}, todo: 0, overdue: 0 };
    summary.items.push(item);
    if (item.kind === "todo") {
      summary.todo += 1;
      if (item.overdue) summary.overdue += 1;
    } else {
      const role = item.actor_role ?? "UNKNOWN";
      summary.doneByRole[role] = (summary.doneByRole[role] ?? 0) + 1;
    }
    days.set(item.day, summary);
  }
  return days;
}

/** i18n key of a journal action: « animal.updated » → « animal_updated ». */
export function auditKey(action: unknown): string {
  return String(action ?? "").replace(/\./g, "_");
}
