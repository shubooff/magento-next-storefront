import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

import { invalid, jsonLdScripts, validateJsonLd } from "../support/structured-data";
import { readStaticShell } from "./support/static-shell";

// Metadata and structured data (P2-9; spec 03, section 6 and check 6), in both projects: CI runs
// them against the fixture origin. Everything is read from the static shell, so the metadata and
// the JSON-LD are proven to be prerendered, not request-time. The JSON-LD is validated offline with
// the pinned schema.org vocabulary (tests/support/structured-data.ts).

function head(html: string): string {
  return html.slice(0, html.indexOf("</head>"));
}

function attribute(html: string, tag: RegExp, name: string): string | null {
  const element = tag.exec(html)?.[0];
  if (!element) return null;
  return new RegExp(`\\b${name}="([^"]*)"`).exec(element)?.[1] ?? null;
}

const meta = (html: string, key: string) =>
  attribute(head(html), new RegExp(`<meta\\b[^>]*\\b(?:name|property)="${key}"[^>]*>`), "content");

const canonical = (html: string) =>
  attribute(head(html), /<link\b[^>]*\brel="canonical"[^>]*>/, "href");

async function validStructuredData(html: string) {
  const items = jsonLdScripts(html);
  expect(invalid(await validateJsonLd(items))).toEqual([]);
  return items;
}

test("a product page's shell has its metadata and valid Product and BreadcrumbList data", async ({
  page,
  request,
}) => {
  const { html } = await readStaticShell(request, "/e2e-simple", { warm: true });

  expect(html).toMatch(/<title>E2E Simple<\/title>/);
  expect(new URL(canonical(html) ?? "").pathname).toBe("/e2e-simple");
  expect(meta(html, "robots")).toBeNull();
  expect(meta(html, "description")).toBe("E2E Simple is browser-test data.");
  expect(meta(html, "og:title")).toBe("E2E Simple");
  expect(meta(html, "og:locale")).toBe("en_US");
  // The base image (E2E Simple has none, so Magento's placeholder).
  expect(meta(html, "og:image")).toMatch(/^https?:\/\//);
  expect(meta(html, "twitter:card")).toBe("summary_large_image");
  // The tags Next.js's metadata cannot write, placed in the head by React.
  expect(meta(html, "og:type")).toBe("product");
  expect(meta(html, "product:price:amount")).toMatch(/^\d+(\.\d+)?$/);
  expect(meta(html, "product:price:currency")).toBe("USD");

  const items = await validStructuredData(html);
  const product = items.find((item) => item["@type"] === "Product");
  expect(product).toMatchObject({
    name: "E2E Simple",
    sku: "E2E-SIMPLE",
    offers: {
      "@type": "Offer",
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
    },
  });
  // Magento's guest price, the one the page shows.
  expect(String((product?.offers as { price: number } | undefined)?.price)).toBe(
    meta(html, "product:price:amount"),
  );
  const trail = items.find((item) => item["@type"] === "BreadcrumbList");
  expect(
    ((trail?.itemListElement ?? []) as Array<{ name: string; item: string }>).map(
      ({ name, item }) => [name, new URL(item).pathname],
    ),
  ).toEqual([
    ["E2E fixtures", "/e2e"],
    ["E2E product types", "/e2e/types"],
    ["E2E Simple", "/e2e-simple"],
  ]);

  // Spec 03 check 6: one <h1> on the rendered page. The preloaded LCP image is checked by the
  // product page's static-shell test.
  await page.goto("/e2e-simple");
  await expect(page.getByRole("heading", { level: 1, name: "E2E Simple" })).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  // The trail the BreadcrumbList describes is the one the page shows after "Home" (D-101: the
  // visible trail starts at the home page, the structured data leaves it out).
  const shown = page.getByRole("navigation", { name: en.product.breadcrumb });
  await expect(shown.getByRole("link")).toHaveText([
    en.header.home,
    "E2E fixtures",
    "E2E product types",
  ]);
  await expect(shown.getByRole("link", { name: en.header.home })).toHaveAttribute("href", "/");
  await expect(shown.locator('[aria-current="page"]')).toHaveText("E2E Simple");
  await expect(shown.getByRole("link", { name: "E2E product types" })).toHaveAttribute(
    "href",
    "/e2e/types",
  );
});

test("a product whose price is a range is an AggregateOffer", async ({ request }) => {
  const { html } = await readStaticShell(request, "/e2e-config", { warm: true });
  const items = await validStructuredData(html);
  const product = items.find((item) => item["@type"] === "Product");
  expect(product?.offers).toMatchObject({ "@type": "AggregateOffer", priceCurrency: "USD" });
  const offers = product?.offers as { lowPrice: number; highPrice: number } | undefined;
  expect(offers?.highPrice).toBeGreaterThan(offers?.lowPrice ?? Infinity);
});

test("a sold-out product's offer is OutOfStock", async ({ request }) => {
  const { html } = await readStaticShell(request, "/e2e-soldout", { warm: true });
  const items = await validStructuredData(html);
  expect(items.find((item) => item["@type"] === "Product")?.offers).toMatchObject({
    availability: "https://schema.org/OutOfStock",
  });
});

test("a category's default view is canonical, with a valid BreadcrumbList", async ({
  page,
  request,
}) => {
  const { html } = await readStaticShell(request, "/e2e/types", { warm: true });
  expect(html).toMatch(/<title>E2E product types<\/title>/);
  expect(new URL(canonical(html) ?? "").pathname).toBe("/e2e/types");
  expect(meta(html, "robots")).toBeNull();
  expect(meta(html, "og:type")).toBe("website");

  const items = await validStructuredData(html);
  expect(items.map((item) => item["@type"])).toEqual(["BreadcrumbList"]);

  await page.goto("/e2e/types");
  await expect(page.locator("h1")).toHaveCount(1);
});

// Read as HTML rather than opened in a browser: the page's product links would be prefetched, and
// those requests would need recordings of their own in the fixture origin.
test("a sorted category view is noindex, follow, keeping the category's title", async ({
  request,
}) => {
  const html = await (await request.get("/e2e/types?sort=name")).text();
  expect(html).toMatch(/<title>E2E product types<\/title>/);
  // The refine view's metadata waits for its uncached Magento call, so Next.js streams it into the
  // body for a browser (and into the head for an HTML-limited bot).
  expect(attribute(html, /<meta\b[^>]*\bname="robots"[^>]*>/, "content")).toBe("noindex, follow");
  expect(html).not.toMatch(/<link\b[^>]*\brel="canonical"/);
});

test("the home page's shell has valid Organization and WebSite data", async ({ request }) => {
  const { html } = await readStaticShell(request, "/", { postponed: false });
  expect(new URL(canonical(html) ?? "").pathname).toBe("/");
  const items = await validStructuredData(html);
  const website = items.find((item) => item["@type"] === "WebSite");
  expect(website?.potentialAction).toMatchObject({
    "@type": "SearchAction",
    target: { urlTemplate: expect.stringMatching(/\/search\?q=\{search_term_string\}$/) },
  });
  expect(items.some((item) => item["@type"] === "Organization")).toBe(true);
});

test("the search page is noindex, follow, without a canonical URL", async ({ request }) => {
  const html = await (await request.get("/search?q=dress")).text();
  expect(html).toContain(`<title>${en.search.title}</title>`);
  expect(meta(html, "robots")).toBe("noindex, follow");
  expect(canonical(html)).toBeNull();
});
