import { describe, expect, it } from "vitest";

import { EMPTY_FIELDS, actPayload, missingField, momentOf, typesForDay } from "./vetActModel";

const TODAY = "2026-09-27";

describe("veterinary act form", () => {
  it("offers only a visit for a day still to come", () => {
    expect(typesForDay("2026-09-30", TODAY)).toEqual(["VISIT"]);
    expect(typesForDay(TODAY, TODAY)).toContain("VACCINATION");
  });

  it("says what is missing before sending", () => {
    expect(missingField("VACCINATION", EMPTY_FIELDS, 0, TODAY)).toBe("vetAct.missing.animals");
    expect(missingField("VACCINATION", EMPTY_FIELDS, 2, TODAY)).toBe("vetAct.missing.vaccine");
    const early = { ...EMPTY_FIELDS, vaccine: "Bovilis", booster_due_on: TODAY };
    expect(missingField("VACCINATION", early, 1, TODAY)).toBe("vetAct.missing.boosterAfter");
    expect(missingField("VACCINATION", { ...early, booster_due_on: "2026-10-20" }, 1, TODAY)).toBeNull();
    expect(missingField("TREATMENT", { ...EMPTY_FIELDS, product: "Mastijet", dose: "1", end_date: "2026-09-26" }, 1, TODAY)).toBe(
      "vetAct.missing.endDate",
    );
    expect(missingField("DIAGNOSIS", { ...EMPTY_FIELDS, diagnosis: "OTHER" }, 1, TODAY)).toBe("vetAct.missing.otherLabel");
    expect(missingField("VISIT", { ...EMPTY_FIELDS, reason: "Contrôle" }, 0, TODAY)).toBeNull();
  });

  it("builds the request with the chosen day and empty fields left out", () => {
    const vaccine = actPayload("VACCINATION", { ...EMPTY_FIELDS, vaccine: " Bovilis BVD ", dose: "2 ml" }, TODAY, TODAY);
    expect(vaccine).toMatchObject({ administered_on: TODAY, vaccine: "Bovilis BVD", dose: "2 ml", disease: null, booster_due_on: null });
    const treatment = actPayload("TREATMENT", { ...EMPTY_FIELDS, product: "Mastijet", dose: "1", end_date: "2026-09-29", milk_withdrawal_days: "3" }, TODAY, TODAY);
    expect(treatment).toMatchObject({ start_date: TODAY, end_date: "2026-09-29", milk_withdrawal_days: 3, meat_withdrawal_days: 0 });
    const visit = actPayload("VISIT", { ...EMPTY_FIELDS, reason: "Contrôle" }, "2026-09-20", TODAY, ["a1"]);
    expect(visit).toMatchObject({ planned_for: "2026-09-20T12:00:00+01:00", animal_ids: ["a1"] });
  });

  it("dates an act of today now, and another day at noon on the farm", () => {
    const now = new Date("2026-09-27T08:15:00Z");
    expect(momentOf(TODAY, TODAY, now)).toBe(now.toISOString());
    expect(momentOf("2026-09-25", TODAY, now)).toBe("2026-09-25T12:00:00+01:00");
  });
});
