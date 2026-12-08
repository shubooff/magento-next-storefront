import { describe, expect, it } from "vitest";

import { crawlersWelcome, robotsTxt } from "@/lib/sitemap/robots";
import { PRODUCTS_PER_SHARD, shardRange, ShardStarts } from "@/lib/sitemap/shards";
import { absoluteUrl, sitemapIndex, urlSet } from "@/lib/sitemap/xml";

const ORIGIN = "https://www.example.com";

function idsFrom(first: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => first + index * 2);
}

describe("ShardStarts", () => {
  it("has no shard without products", () => {
    const starts = new ShardStarts();
    starts.add([]);
    expect(starts.starts).toEqual([]);
  });

  it("starts one shard after 0 for up to 5,000 products", () => {
    const starts = new ShardStarts();
    starts.add(idsFrom(10, PRODUCTS_PER_SHARD));
    expect(starts.starts).toEqual([0]);
  });

  it("starts the next shard after the 5,000th ID, across pages", () => {
    const ids = idsFrom(10, 2 * PRODUCTS_PER_SHARD + 1);
    const starts = new ShardStarts();
    for (let page = 0; page < ids.length; page += 1000) starts.add(ids.slice(page, page + 1000));
    expect(starts.starts).toEqual([
      0,
      ids[PRODUCTS_PER_SHARD - 1],
      ids[2 * PRODUCTS_PER_SHARD - 1],
    ]);
  });
});

describe("shardRange", () => {
  it("bounds each shard by the next one's start", () => {
    expect(shardRange([0, 50, 90], 1)).toEqual({ after: 0, through: 50 });
    expect(shardRange([0, 50, 90], 2)).toEqual({ after: 50, through: 90 });
    expect(shardRange([0, 50, 90], 3)).toEqual({ after: 90, through: null });
  });

  it("has no shard outside the list", () => {
    expect(shardRange([0, 50], 0)).toBeNull();
    expect(shardRange([0, 50], 3)).toBeNull();
    expect(shardRange([0, 50], 1.5)).toBeNull();
    expect(shardRange([], 1)).toBeNull();
  });
});

describe("sitemap XML", () => {
  it("lists absolute, percent-encoded and escaped URLs with lastmod", () => {
    const xml = urlSet(ORIGIN, [
      { path: "", lastmod: "2026-11-21T06:42:43Z" },
      { path: "women/clothing", lastmod: null },
      { path: "ქუდი&co", lastmod: null },
    ]);
    expect(xml).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        "<url><loc>https://www.example.com/</loc><lastmod>2026-11-21T06:42:43Z</lastmod></url>\n" +
        "<url><loc>https://www.example.com/women/clothing</loc></url>\n" +
        "<url><loc>https://www.example.com/%E1%83%A5%E1%83%A3%E1%83%93%E1%83%98&amp;co</loc></url>\n" +
        "</urlset>\n",
    );
  });

  it("indexes the shards", () => {
    expect(sitemapIndex(ORIGIN, ["sitemap/products/1.xml", "sitemap/cms.xml"])).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        "<sitemap><loc>https://www.example.com/sitemap/products/1.xml</loc></sitemap>\n" +
        "<sitemap><loc>https://www.example.com/sitemap/cms.xml</loc></sitemap>\n" +
        "</sitemapindex>\n",
    );
  });

  it("keeps a local origin's port", () => {
    expect(absoluteUrl("http://shop.test:3000", "about-us")).toBe("http://shop.test:3000/about-us");
  });
});

describe("robots", () => {
  it("welcomes crawlers on production at the canonical host only", () => {
    expect(crawlersWelcome("production", ORIGIN, "www.example.com")).toBe(true);
    expect(crawlersWelcome("production", ORIGIN, "WWW.Example.com")).toBe(true);
    expect(crawlersWelcome("production", ORIGIN, "shop-abc123.vercel.app")).toBe(false);
    expect(crawlersWelcome("production", ORIGIN, null)).toBe(false);
    for (const deployment of ["local", "ci", "preview", "staging"] as const) {
      expect(crawlersWelcome(deployment, ORIGIN, "www.example.com")).toBe(false);
    }
  });

  it("disallows everything when closed", () => {
    expect(robotsTxt(false, ORIGIN)).toBe("User-agent: *\nDisallow: /\n");
  });

  it("closes a code-owned page without closing catalogue paths that start like it", () => {
    const rules = robotsTxt(true, ORIGIN)
      .split("\n")
      .filter((line) => line.startsWith("Disallow: "))
      .map((line) => line.slice("Disallow: ".length));
    // Prefix matching with `$` as end anchor, as Google and Bing read robots.txt.
    const closed = (path: string) =>
      rules.some((rule) =>
        rule.endsWith("$") ? path === rule.slice(0, -1) : path.startsWith(rule),
      );
    for (const path of ["/cart", "/cart?x=1", "/account", "/account/orders", "/customer/account"]) {
      expect(closed(path), path).toBe(true);
    }
    for (const path of ["/cartoon-t-shirt", "/accounting-desk", "/registers", "/sign-in-sheet"]) {
      expect(closed(path), path).toBe(false);
    }
  });

  it("names the sitemap and keeps private paths out when open", () => {
    const txt = robotsTxt(true, ORIGIN);
    expect(txt).toMatch(/^User-agent: \*\n/);
    expect(txt).not.toMatch(/^Disallow: \/$/m);
    expect(txt).toContain("Disallow: /checkout$\n");
    expect(txt).toContain("Disallow: /checkout?\n");
    expect(txt).toContain("Disallow: /checkout/\n");
    expect(txt).toContain("Disallow: /customer/\n");
    expect(txt).toMatch(/\nSitemap: https:\/\/www\.example\.com\/sitemap\.xml\n$/);
  });
});
