// The sitemap protocol's XML (https://www.sitemaps.org/protocol.html). Pure, so it is unit-tested.

import type { SitemapEntry } from "@/lib/sitemap/types";

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n';
const NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9";

function escape(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** The absolute URL of a public path, percent-encoded as the protocol requires. */
export function absoluteUrl(origin: string, path: string): string {
  return new URL(`/${path}`, origin).href;
}

export function urlSet(origin: string, entries: readonly SitemapEntry[]): string {
  const urls = entries.map((entry) => {
    const lastmod = entry.lastmod ? `<lastmod>${escape(entry.lastmod)}</lastmod>` : "";
    return `<url><loc>${escape(absoluteUrl(origin, entry.path))}</loc>${lastmod}</url>`;
  });
  return `${XML_HEADER}<urlset xmlns="${NAMESPACE}">\n${urls.join("\n")}\n</urlset>\n`;
}

/** `paths` are the shards' public paths, such as "sitemap/cms.xml". */
export function sitemapIndex(origin: string, paths: readonly string[]): string {
  const sitemaps = paths.map(
    (path) => `<sitemap><loc>${escape(absoluteUrl(origin, path))}</loc></sitemap>`,
  );
  return `${XML_HEADER}<sitemapindex xmlns="${NAMESPACE}">\n${sitemaps.join("\n")}\n</sitemapindex>\n`;
}

export const XML_HEADERS = { "Content-Type": "application/xml; charset=utf-8" } as const;
