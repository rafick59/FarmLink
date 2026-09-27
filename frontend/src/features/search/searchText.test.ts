import { describe, expect, it } from "vitest";

import { pageOf } from "../animals/pagination";
import { matchesSearch, normalizeText } from "./searchText";

describe("search", () => {
  it("ignores accents, capitals and Arabic short vowels", () => {
    expect(normalizeText("Génisse ÉTÉ")).toBe("genisse ete");
    expect(matchesSearch("merinos", ["Mérinos"])).toBe(true);
    expect(matchesSearch("بَقَرَة", ["بقرة"])).toBe(true);
    expect(matchesSearch("أحمد", ["احمد"])).toBe(true);
  });

  it("finds several words in any order across fields", () => {
    expect(matchesSearch("luna lp-001", ["LP-001", "Luna"])).toBe(true);
    expect(matchesSearch("luna milo", ["LP-001", "Luna"])).toBe(false);
    expect(matchesSearch("  ", ["anything"])).toBe(true);
  });
});

describe("numbered pages", () => {
  it("cuts the list in pages of twelve and keeps the page in range", () => {
    const items = Array.from({ length: 30 }, (_, index) => index);
    expect(pageOf(items, 1)).toMatchObject({ pages: 3, page: 1 });
    expect(pageOf(items, 3).items).toEqual([24, 25, 26, 27, 28, 29]);
    expect(pageOf(items, 9).page).toBe(3);
    expect(pageOf([], 1)).toMatchObject({ pages: 1, page: 1, items: [] });
  });
});
