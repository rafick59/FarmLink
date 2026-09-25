import { describe, expect, it } from "vitest";

import type { FamilyMember } from "../../types/livestock";
import { suggestedBreed } from "./breeds";
import { buildFamilyLayout } from "./familyLayout";
import { parentDraftComplete, parentPayload, unknownParent, type ParentDraft } from "./parentDraft";

function member(id: string, mother: string | null = null, father: string | null = null): FamilyMember {
  return {
    id,
    ear_tag: id.toUpperCase(),
    name: id,
    species: "COW",
    breed: "HOLSTEIN",
    sex: "FEMALE",
    birth_date: null,
    status: "ACTIVE",
    origin: "ACQUIRED",
    mother_id: mother,
    father_id: father,
  };
}

describe("family tree layout", () => {
  // grand-mère → mère (+ taureau) → bella → veau → petit-veau ; sœur = même mère ; demi-frère = même père
  const members = [
    member("grandmother"),
    member("mother", "grandmother"),
    member("bull"),
    member("bella", "mother", "bull"),
    member("sister", "mother", "bull"),
    member("halfBrother", null, "bull"),
    member("calf", "bella"),
    member("grandcalf", "calf"),
  ];

  it("places every known generation around the animal", () => {
    const layout = buildFamilyLayout(members, "bella");

    expect(layout?.ancestors.map((level) => level.map((item) => item.member.id))).toEqual([["mother", "bull"], ["grandmother"]]);
    expect(layout?.ancestors[1][0]).toMatchObject({ relation: "mother", relativeOf: { id: "mother" } });
    expect(layout?.siblings.map((sibling) => [sibling.member.id, sibling.kind])).toEqual([
      ["sister", "full"],
      ["halfBrother", "sameFather"],
    ]);
    expect(layout?.descendants.map((level) => level.map((item) => item.member.id))).toEqual([["calf"], ["grandcalf"]]);
  });

  it("never loops, even on inconsistent data", () => {
    const loop = [member("a", "b"), member("b", "a")];

    expect(buildFamilyLayout(loop, "a")?.ancestors.map((level) => level.map((item) => item.member.id))).toEqual([["b"]]);
  });
});

describe("parent drafts sent to the API", () => {
  const grandmother: ParentDraft = { mode: "existing", id: "gm-1" };
  const mother: ParentDraft = {
    mode: "new",
    name: "Rosa",
    earTag: "",
    breed: "HOLSTEIN",
    birthDate: "2019-02-01",
    showParents: true,
    mother: grandmother,
    father: unknownParent,
  };

  it("sends a new ancestor with its own known parents", () => {
    expect(parentPayload(mother)).toEqual({
      new: { name: "Rosa", ear_tag: undefined, breed: "HOLSTEIN", birth_date: "2019-02-01", mother: { existing_id: "gm-1" }, father: null },
    });
    expect(parentPayload(unknownParent)).toBeNull();
  });

  it("requires a name or a number for every new ancestor", () => {
    expect(parentDraftComplete(mother)).toBe(true);
    expect(parentDraftComplete({ ...mother, name: " " })).toBe(false);
    expect(parentDraftComplete({ ...mother, mother: { ...mother, name: "", earTag: "" } })).toBe(false);
  });
});

describe("breed proposed for a newborn", () => {
  it("keeps a shared breed and proposes a crossbreed otherwise", () => {
    expect(suggestedBreed("HOLSTEIN", "HOLSTEIN")).toBe("HOLSTEIN");
    expect(suggestedBreed("HOLSTEIN", null)).toBe("HOLSTEIN");
    expect(suggestedBreed("HOLSTEIN", "ANGUS")).toBe("CROISEE");
  });
});
