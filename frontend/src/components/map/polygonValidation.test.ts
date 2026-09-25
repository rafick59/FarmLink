import { describe, expect, it } from "vitest";

import { validateFarmDrawing } from "./polygonValidation";

const farm: [number, number][] = [
  [10, 36],
  [10.02, 36],
  [10.02, 36.02],
  [10, 36.02],
];

describe("farm drawing validation", () => {
  it("accepts a zone fully inside its farm", () => {
    expect(
      validateFarmDrawing(farm, [
        { name: "North pasture", points: [[10.002, 36.002], [10.009, 36.002], [10.009, 36.009]] },
      ]),
    ).toBeNull();
  });

  it("rejects a boundary that crosses itself", () => {
    expect(
      validateFarmDrawing(
        [[10, 36], [10.02, 36.02], [10, 36.02], [10.02, 36]],
        [{ name: "Zone 1", points: [[10.002, 36.002], [10.009, 36.002], [10.009, 36.009]] }],
      ),
    ).toEqual({ code: "farmSelfIntersection" });
  });

  it("rejects a zone outside the farm", () => {
    expect(
      validateFarmDrawing(farm, [
        { name: "Outside", points: [[10.03, 36.03], [10.04, 36.03], [10.04, 36.04]] },
      ]),
    ).toEqual({ code: "zoneOutsideFarm", zoneIndex: 0 });
  });

  it("rejects overlapping zones", () => {
    expect(
      validateFarmDrawing(farm, [
        { name: "Zone A", points: [[10.002, 36.002], [10.012, 36.002], [10.012, 36.012], [10.002, 36.012]] },
        { name: "Zone B", points: [[10.008, 36.008], [10.016, 36.008], [10.016, 36.016], [10.008, 36.016]] },
      ]),
    ).toEqual({ code: "zonesOverlap", zoneIndex: 0, otherIndex: 1 });
  });
});
