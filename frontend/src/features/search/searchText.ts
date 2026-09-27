/**
 * Search that forgives: no accents, no capitals, no Arabic short vowels,
 * several words in any order (« luna lp » finds « LP-001 · Luna »).
 */
export function normalizeText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // accents (é → e) and Arabic harakat
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .trim();
}

export function matchesSearch(query: string, fields: unknown[]): boolean {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = fields.map(normalizeText).join(" ");
  return words.every((word) => haystack.includes(word));
}
