import { describe, expect, it } from "vitest";

import type { CalendarItem } from "../../api/calendarApi";
import { auditKey, monthGrid, monthRange, shiftMonth, summariseByDay } from "./calendarModel";

function item(partial: Partial<CalendarItem>): CalendarItem {
  return {
    id: Math.random().toString(),
    kind: "done",
    type: "DIAGNOSIS",
    day: "2026-09-26",
    at: null,
    actor_id: null,
    actor_name: null,
    actor_role: null,
    animal_id: null,
    animal_label: null,
    overdue: false,
    data: {},
    ...partial,
  };
}

describe("calendar month", () => {
  it("knows the first and last day, across years", () => {
    expect(monthRange("2026-02")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(monthRange("2028-02").end).toBe("2028-02-29");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });

  it("builds Monday-first weeks of seven cells", () => {
    // September 2026 starts on a Tuesday and has 30 days.
    const weeks = monthGrid("2026-09");
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0][0]).toBeNull();
    expect(weeks[0][1]).toBe("2026-09-01");
    expect(weeks.flat().filter(Boolean)).toHaveLength(30);
    expect(weeks[weeks.length - 1].includes("2026-09-30")).toBe(true);
  });
});

describe("day summaries", () => {
  it("counts done actions by role and planned things apart", () => {
    const days = summariseByDay([
      item({ actor_role: "VETERINARIAN" }),
      item({ actor_role: "VETERINARIAN", type: "TREATMENT" }),
      item({ actor_role: "FARM_WORKER", type: "VACCINATION" }),
      item({ kind: "todo", type: "MILK_RELEASE", overdue: true }),
      item({ day: "2026-09-27", kind: "todo", type: "VISIT_PLANNED" }),
    ]);
    const today = days.get("2026-09-26");
    expect(today?.doneByRole).toEqual({ VETERINARIAN: 2, FARM_WORKER: 1 });
    expect([today?.todo, today?.overdue]).toEqual([1, 1]);
    expect(days.get("2026-09-27")?.items).toHaveLength(1);
  });

  it("turns journal actions into translation keys", () => {
    expect(auditKey("animal.updated")).toBe("animal_updated");
    expect(auditKey(undefined)).toBe("");
  });
});
