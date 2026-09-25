import type { FamilyMember } from "../../types/livestock";

export type FamilyRelation = "mother" | "father" | "child";
export type SiblingKind = "full" | "sameMother" | "sameFather";

/** Un membre placé dans l'arbre, avec l'animal auquel il est relié (« Mère de Rosa »). */
export type PlacedMember = { member: FamilyMember; relation: FamilyRelation; relativeOf: FamilyMember };
export type PlacedSibling = { member: FamilyMember; kind: SiblingKind };

export type FamilyLayout = {
  focus: FamilyMember;
  /** ancestors[0] = parents, ancestors[1] = grands-parents… aussi loin que la lignée est connue. */
  ancestors: PlacedMember[][];
  siblings: PlacedSibling[];
  /** descendants[0] = enfants, descendants[1] = petits-enfants… */
  descendants: PlacedMember[][];
};

/**
 * Range toute la lignée connue autour d'un animal : générations d'ancêtres vers le haut,
 * générations de descendants vers le bas, frères et sœurs à côté. Robuste aux données
 * incohérentes : un animal n'est jamais placé deux fois.
 */
export function buildFamilyLayout(members: FamilyMember[], focusId: string): FamilyLayout | null {
  const byId = new Map(members.map((member) => [member.id, member]));
  const focus = byId.get(focusId);
  if (!focus) return null;
  const placed = new Set([focus.id]);

  const ancestors: PlacedMember[][] = [];
  let generation = [focus];
  while (generation.length) {
    const parents: PlacedMember[] = [];
    for (const child of generation) {
      for (const relation of ["mother", "father"] as const) {
        const parent = byId.get((relation === "mother" ? child.mother_id : child.father_id) ?? "");
        if (parent && !placed.has(parent.id)) {
          placed.add(parent.id);
          parents.push({ member: parent, relation, relativeOf: child });
        }
      }
    }
    if (parents.length) ancestors.push(parents);
    generation = parents.map((item) => item.member);
  }

  const siblings: PlacedSibling[] = members
    .filter((member) => member.id !== focus.id && !placed.has(member.id))
    .flatMap((member) => {
      const sameMother = Boolean(focus.mother_id && member.mother_id === focus.mother_id);
      const sameFather = Boolean(focus.father_id && member.father_id === focus.father_id);
      if (!sameMother && !sameFather) return [];
      const kind: SiblingKind = sameMother && sameFather ? "full" : sameMother ? "sameMother" : "sameFather";
      return [{ member, kind }];
    });
  siblings.forEach((sibling) => placed.add(sibling.member.id));

  const descendants: PlacedMember[][] = [];
  generation = [focus];
  while (generation.length) {
    const children: PlacedMember[] = [];
    for (const parent of generation) {
      for (const member of members) {
        if (!placed.has(member.id) && (member.mother_id === parent.id || member.father_id === parent.id)) {
          placed.add(member.id);
          children.push({ member, relation: "child", relativeOf: parent });
        }
      }
    }
    if (children.length) descendants.push(children);
    generation = children.map((item) => item.member);
  }

  return { focus, ancestors, siblings, descendants };
}
