import { expect, test } from "@playwright/test";
import type { APIRequestContext } from "@playwright/test";

// Sitemap and robots (roadmap P2-10; spec 02, section 9), against `next build && next start` with
// local Magento or the fixture origin. The browser-test fixtures (Shubo_E2eFixtures) give known URLs:
// e2e-simple and the e2e categories are listed; the custom rewrites to e2e-simple, the store's 404
// and home CMS pages' own paths are not. The demo catalogue's inactive "archive" category and
// "old-lookbook" page are not listed either, nor Magento's HTML-only `enable-cookies` page: only pages
// with a published tree are on the shop (spec 04 check 19, D-114).

const NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9";

/** The `<loc>`s of a sitemap document, checked to be the protocol's well-formed XML. */
async function locs(
  request: APIRequestContext,
  path: string,
  root: "urlset" | "sitemapindex",
): Promise<string[]> {
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/xml; charset=utf-8");
  const xml = await response.text();
  expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
  expect(xml).toContain(`<${root} xmlns="${NAMESPACE}">`);
  const child = root === "urlset" ? "url" : "sitemap";
  const entries = [...xml.matchAll(new RegExp(`<${child}>(.*?)</${child}>`, "g"))].map(
    (m) => m[1]!,
  );
  expect(xml.match(new RegExp(`<${child}>`, "g"))?.length ?? 0).toBe(entries.length);
  for (const entry of entries) {
    expect(entry).toMatch(
      /^<loc>[^<>&]*(&amp;[^<>&]*)*<\/loc>(<lastmod>\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ<\/lastmod>)?$/,
    );
  }
  return entries.map((entry) => /<loc>(.*?)<\/loc>/.exec(entry)![1]!.replaceAll("&amp;", "&"));
}

test("the sitemap index lists the shards, and they list every URL once", async ({ request }) => {
  const shards = await locs(request, "/sitemap.xml", "sitemapindex");
  const origin = new URL(shards[0]!).origin;
  const shardPaths = shards.map((loc) => {
    expect(new URL(loc).origin).toBe(origin);
    return new URL(loc).pathname;
  });
  expect(shardPaths).toEqual([
    "/sitemap/products/1.xml",
    "/sitemap/categories.xml",
    "/sitemap/cms.xml",
  ]);

  const paths: string[] = [];
  for (const shard of shardPaths) {
    for (const loc of await locs(request, shard, "urlset")) {
      expect(new URL(loc).origin).toBe(origin);
      paths.push(new URL(loc).pathname);
    }
  }
  expect(new Set(paths).size).toBe(paths.length);
  for (const listed of ["/", "/e2e-simple", "/e2e-page-50", "/e2e", "/e2e/types", "/e2e-cms"]) {
    expect(paths).toContain(listed);
  }
  for (const unlisted of [
    "/home",
    "/no-route",
    "/old-lookbook",
    "/enable-cookies",
    "/archive",
    "/e2e-old-simple",
    "/e2e-moved-simple",
    "/e2e-alias-simple",
  ]) {
    expect(paths).not.toContain(unlisted);
  }
});

test("a shard that does not exist answers 404", async ({ request }) => {
  for (const path of ["/sitemap/products/2.xml", "/sitemap/products/0.xml", "/sitemap/other.xml"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test("robots.txt disallows everything outside production", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  expect(response.headers()["x-robots-tag"]).toBe("noindex");
  expect(await response.text()).toBe("User-agent: *\nDisallow: /\n");
});
