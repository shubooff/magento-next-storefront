import { Link } from "@/components/ui/link";

// The link grid of tests/e2e/link-prefetch.spec.ts. The first row prefetches fully; the second row
// is in the viewport with the default prefetch; the third prefetches only on hover (the menus'
// links); the last row starts below the fold and ends with a link hidden by `visibility: hidden`.
const ROWS = [
  { name: "first", prefetch: "full", items: [1, 2, 3, 4] },
  { name: "second", prefetch: "intent", items: [5, 6, 7, 8] },
  { name: "hover", prefetch: "hover", items: [14, 15] },
] as const;
const BELOW_FOLD = [9, 10, 11, 12];

export default function LinksFixture() {
  return (
    <main>
      <h1>Links</h1>
      {ROWS.map((row) => (
        <ul key={row.name} data-row={row.name} style={{ display: "flex", gap: "1rem" }}>
          {row.items.map((item) => (
            <li key={item}>
              <Link href={`/default/e2e/item/${item}.test`} prefetch={row.prefetch}>
                Item {item}
              </Link>
            </li>
          ))}
        </ul>
      ))}
      <div style={{ height: "300vh" }} />
      <ul data-row="below-fold" style={{ display: "flex", gap: "1rem" }}>
        {BELOW_FOLD.map((item) => (
          <li key={item}>
            <Link href={`/default/e2e/item/${item}.test`}>Item {item}</Link>
          </li>
        ))}
        <li style={{ visibility: "hidden" }}>
          <Link href="/default/e2e/item/13.test">Item 13</Link>
        </li>
      </ul>
      <div style={{ height: "100vh" }} />
    </main>
  );
}
