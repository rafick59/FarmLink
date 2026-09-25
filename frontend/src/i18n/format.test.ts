import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { changeLanguage } from ".";
import { ageParts, todayIsoDate, useFormatters } from "./format";

describe("age computed from the birth date", () => {
  it("counts full years, months and days", () => {
    expect(ageParts("2024-03-12", "2026-09-25")).toEqual({ years: 2, months: 6, days: 13 });
    expect(ageParts("2026-09-25", "2026-09-25")).toEqual({ years: 0, months: 0, days: 0 });
  });

  it("does not count a month before its day is reached", () => {
    expect(ageParts("2026-01-31", "2026-03-01")).toEqual({ years: 0, months: 1, days: 1 });
    expect(ageParts("2025-09-26", "2026-09-25")).toEqual({ years: 0, months: 11, days: 30 });
  });

  it("uses the farm's date (Africa/Tunis) for today", () => {
    // 23:30 UTC le 25/09 = 00:30 le 26/09 à Tunis.
    expect(todayIsoDate(new Date("2026-09-25T23:30:00Z"))).toBe("2026-09-26");
  });
});

describe("age and birth date formatting", () => {
  afterEach(() => {
    act(() => changeLanguage("fr"));
    vi.useRealTimers();
  });

  function formatters(language: "fr" | "ar") {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T10:00:00Z"));
    act(() => changeLanguage(language));
    return renderHook(() => useFormatters()).result.current;
  }

  it("formats in French", () => {
    const { formatAge, formatDate } = formatters("fr");
    expect(formatDate("2024-03-12")).toBe("12/03/2024");
    expect(formatAge("2024-03-12")).toBe("2 ans et 6 mois");
    expect(formatAge("2025-09-25")).toBe("1 an");
    expect(formatAge("2026-09-20")).toBe("5 jours");
    expect(formatAge("2026-09-25")).toBe("nouveau-né");
  });

  it("uses the Arabic plural forms", () => {
    const { formatAge } = formatters("ar");
    expect(formatAge("2024-09-25")).toBe("سنتان");
    expect(formatAge("2021-03-25")).toBe("5 سنوات و6 أشهر");
    expect(formatAge("2025-10-01")).toBe("11 شهرًا");
    expect(formatAge("2026-08-25")).toBe("شهر واحد");
  });
});
