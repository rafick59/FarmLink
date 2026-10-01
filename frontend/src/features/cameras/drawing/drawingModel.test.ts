import { describe, expect, it } from "vitest";

import type { ImagePoint } from "../../../api/camerasApi";
import {
  defaultRules,
  directionArrow,
  flipSide,
  isSimple,
  warnings,
  newLine,
  newPlace,
  nextName,
  polygonArea,
  problems,
  roundPoint,
  sideOf,
} from "./drawingModel";

const square: ImagePoint[] = [
  [0.1, 0.1],
  [0.4, 0.1],
  [0.4, 0.4],
  [0.1, 0.4],
];

describe("places", () => {
  it("measures and checks the drawn surface like the server", () => {
    expect(polygonArea(square)).toBeCloseTo(0.09, 9);
    expect(isSimple(square)).toBe(true);
    expect(isSimple([square[0], square[2], square[1], square[3]])).toBe(false); // crossed
  });

  it("starts with rules that fit its kind", () => {
    expect(defaultRules("interdite")).toEqual({ human_alert: true, animal_alert: true, dog_alert: true, track_time: false });
    expect(defaultRules("abreuvoir")).toMatchObject({ human_alert: false, track_time: true });
  });

  it("lists what prevents saving", () => {
    const ok = newPlace("auge", square, "Auge");
    expect(problems({ places: [ok], lines: [] })).toEqual([]);
    const found = problems({
      places: [
        ok,
        { ...ok, name: " auge " },
        newPlace("repos", [square[0], square[2], square[1], square[3]], "Repos"),
        newPlace("zone", [[0.1, 0.1], [0.11, 0.1], [0.1, 0.11]], "Petite"),
        { ...newPlace("zone", square, "Zone"), owner: true },
        newPlace("couloir", square.slice(0, 2), ""),
      ],
      lines: [],
    }).map((problem) => `${problem.index}:${problem.code}`);
    expect(found).toEqual(["1:duplicateName", "2:crossing", "3:tooSmall", "4:ownerZone", "5:name", "5:fewPoints"]);
  });
});

describe("crossing lines and their direction", () => {
  // Drawn from left to right, across the middle of the image.
  const line = { ...newLine([[0.2, 0.5], [0.8, 0.5]], "Porte"), zone_a_id: "barn", zone_b_id: "pasture" };

  it("tells on which side a point lies, as the processor will", () => {
    expect(sideOf(line, [0.5, 0.2])).toBe("left"); // above a line drawn to the right
    expect(sideOf(line, [0.5, 0.8])).toBe("right");
  });

  it("points the arrow from zone A to zone B, and flips it", () => {
    const arrow = directionArrow(line); // A on the left = above
    expect(arrow.from[1]).toBeLessThan(0.5);
    expect(arrow.to[1]).toBeGreaterThan(0.5);
    expect(arrow.aLabel[1]).toBeLessThan(arrow.from[1]);
    const flipped = directionArrow(flipSide(line));
    expect(flipped.from[1]).toBeGreaterThan(0.5);
    expect(flipSide(flipSide(line))).toEqual(line);
  });

  it("keeps the arrow and its labels inside the image, even for a line along an edge", () => {
    const bottom = { ...line, image: { points: [[0.2, 0.99], [0.8, 0.99]] as ImagePoint[], a_side: "left" as const } };
    const arrow = directionArrow(bottom);
    for (const point of [arrow.from, arrow.to, arrow.aLabel, arrow.bLabel]) {
      expect(point[1]).toBeGreaterThanOrEqual(0.04);
      expect(point[1]).toBeLessThanOrEqual(0.96);
    }
    expect(arrow.aLabel[1]).toBeLessThan(arrow.bLabel[1]); // A still above B
  });

  it("warns about a line close to an edge (one side may be out of sight)", () => {
    expect(warnings({ places: [], lines: [line] })).toEqual([]);
    const low = { ...line, image: { points: [[0.2, 0.97], [0.8, 0.96]] as ImagePoint[], a_side: "left" as const } };
    expect(warnings({ places: [], lines: [line, low] })).toEqual([{ item: "line", index: 1, code: "nearEdge" }]);
  });

  it("needs two different zones and something to count", () => {
    const codes = (changes: object) => problems({ places: [], lines: [{ ...line, ...changes }] }).map((problem) => problem.code);
    expect(codes({})).toEqual([]);
    expect(codes({ zone_b_id: "" })).toEqual(["zones"]);
    expect(codes({ zone_b_id: "barn" })).toEqual(["sameZones"]);
    expect(codes({ counts: [] })).toEqual(["counts"]);
    expect(codes({ image: { points: [[0.2, 0.5], [0.2, 0.5]], a_side: "left" } })).toEqual(["fewPoints"]);
  });
});

it("gives free default names and keeps points inside the image", () => {
  expect(nextName("Auge", ["auge", "Auge 2"])).toBe("Auge 3");
  expect(nextName("Ligne", [])).toBe("Ligne");
  expect(roundPoint([1.2, -0.1])).toEqual([1, 0]);
  expect(roundPoint([0.1234567891, 0.5])).toEqual([0.123457, 0.5]);
});
