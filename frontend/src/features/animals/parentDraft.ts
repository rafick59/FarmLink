import type { ParentPayload } from "../../types/livestock";

export type ParentRole = "mother" | "father";

/** Brouillon d'un parent dans un formulaire : inconnu, animal déjà enregistré, ou nouvel ancêtre. */
export type ParentDraft =
  | { mode: "unknown" }
  | { mode: "existing"; id: string }
  | {
      mode: "new";
      name: string;
      earTag: string;
      breed: string;
      birthDate: string;
      showParents: boolean;
      mother: ParentDraft;
      father: ParentDraft;
    };

export const unknownParent: ParentDraft = { mode: "unknown" };

export function existingParent(id: string | null | undefined): ParentDraft {
  return id ? { mode: "existing", id } : unknownParent;
}

export function newAncestor(): ParentDraft {
  return { mode: "new", name: "", earTag: "", breed: "", birthDate: "", showParents: false, mother: unknownParent, father: unknownParent };
}

/** Convertit le brouillon en données pour l'API (null = parent inconnu). */
export function parentPayload(draft: ParentDraft): ParentPayload | null {
  if (draft.mode === "unknown") return null;
  if (draft.mode === "existing") return { existing_id: draft.id };
  const ancestorParents = draft.showParents
    ? { mother: parentPayload(draft.mother), father: parentPayload(draft.father) }
    : {};
  return {
    new: {
      name: draft.name.trim() || undefined,
      ear_tag: draft.earTag.trim() || undefined,
      breed: draft.breed.trim() || undefined,
      birth_date: draft.birthDate || undefined,
      ...ancestorParents,
    },
  };
}

/** Un nouvel ancêtre doit avoir un nom ou un numéro, et ses propres parents saisis aussi. */
export function parentDraftComplete(draft: ParentDraft): boolean {
  if (draft.mode === "unknown") return true;
  if (draft.mode === "existing") return Boolean(draft.id);
  const identified = Boolean(draft.name.trim() || draft.earTag.trim());
  return identified && (!draft.showParents || (parentDraftComplete(draft.mother) && parentDraftComplete(draft.father)));
}
