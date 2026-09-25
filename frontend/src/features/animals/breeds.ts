import type { Species } from "../../types/livestock";

/** Code stocké quand la race n'est pas dans la liste : l'utilisateur saisit alors son nom. */
export const OTHER_BREED = "OTHER";
export const CROSSBREED = "CROISEE";

/**
 * Races proposées par espèce (courantes en Tunisie, plus celles déjà présentes dans les données).
 * Le code est stocké tel quel ; son libellé est traduit via enums.breed.
 */
export const breedsBySpecies: Record<Species, string[]> = {
  COW: [
    "HOLSTEIN",
    "FRISONNE",
    "MONTBELIARDE",
    "BRUNE_DES_ALPES",
    "TARENTAISE",
    "FLECKVIEH",
    "BRUNE_ATLAS",
    "ANGUS",
    "LIMOUSINE",
    "CHAROLAISE",
    CROSSBREED,
  ],
  SHEEP: [
    "BARBARINE",
    "QUEUE_FINE_OUEST",
    "NOIRE_DE_THIBAR",
    "SICILO_SARDE",
    "DMAN",
    "MERINO",
    "DORPER",
    CROSSBREED,
  ],
  GOAT: ["LOCALE", "ALPINE", "SAANEN", "DAMASQUINE", "MURCIANA", "BOER", CROSSBREED],
};

export function isListedBreed(species: Species, breed: string) {
  return breedsBySpecies[species].includes(breed);
}

/** Race proposée pour un nouveau-né : celle des parents si elle est commune, sinon « Croisée ». */
export function suggestedBreed(motherBreed: string | null | undefined, fatherBreed: string | null | undefined) {
  if (!motherBreed) return fatherBreed ?? "";
  if (!fatherBreed || fatherBreed === motherBreed) return motherBreed;
  return CROSSBREED;
}
