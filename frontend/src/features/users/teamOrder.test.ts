import { describe, expect, it } from "vitest";

import { byRoleThenName, searchable } from "./teamOrder";

describe("a farm's team", () => {
  it("lists the owner first, then by role, then by name", () => {
    const team = [
      { name: "Sami", role: "FARM_WORKER" },
      { name: "Amira", role: "VETERINARIAN" },
      { name: "Zied", role: "FARM_OWNER" },
      { name: "Ali", role: "FARM_WORKER" },
      { name: "Hela", role: "FARM_MANAGER" },
    ];
    expect(byRoleThenName(team, (member) => member.role, (member) => member.name).map((member) => member.name))
      .toEqual(["Zied", "Hela", "Amira", "Ali", "Sami"]);
  });

  it("finds a name without its accents", () => {
    expect(searchable("Hédi Ben Salah")).toContain("hedi");
  });
});
