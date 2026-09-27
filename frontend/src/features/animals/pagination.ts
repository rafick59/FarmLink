export const PAGE_SIZE = 12;

/** Cards of the page `page` (1-based), and how many pages there are. */
export function pageOf<T>(items: T[], page: number, size = PAGE_SIZE): { items: T[]; pages: number; page: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return { items: items.slice((current - 1) * size, current * size), pages, page: current };
}
