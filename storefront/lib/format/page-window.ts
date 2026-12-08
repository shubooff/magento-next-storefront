// Shared by the listing's page links and the account's order list, which must not import the
// listing's client components.

/** Pages shown on each side of the current one, besides the first and the last. */
const SIBLINGS = 1;

/** The page numbers to show, with null for a gap: 1 … 4 5 6 … 12. */
export function pageWindow(current: number, last: number): (number | null)[] {
  const pages: (number | null)[] = [];
  const from = Math.max(2, current - SIBLINGS);
  const to = Math.min(last - 1, current + SIBLINGS);
  pages.push(1);
  if (from > 2) pages.push(null);
  for (let page = from; page <= to; page += 1) pages.push(page);
  if (to < last - 1) pages.push(null);
  if (last > 1) pages.push(last);
  return pages;
}
