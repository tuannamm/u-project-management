export function pageItems(page: number, count: number, siblings = 1): (number | null)[] {
  const slots = 2 * siblings + 5;
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  if (count <= slots) return range(1, count);
  const p = Math.min(Math.max(page, 1), count);
  if (p <= siblings + 3) return [...range(1, slots - 2), null, count];
  if (p >= count - siblings - 2) return [1, null, ...range(count - slots + 3, count)];
  return [1, null, ...range(p - siblings, p + siblings), null, count];
}

export const pageForResize = (page: number, from: number, to: number) =>
  Math.floor(((page - 1) * from) / to) + 1;
