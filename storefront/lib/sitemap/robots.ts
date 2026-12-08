// robots.txt (spec 02, section 9; spec 09, section 5). Pure, so it is unit-tested.

import type { Deployment } from "@/lib/config/env";

/**
 * Pages no crawler needs: code-owned pages per visitor, Magento's e-mail link paths and the editor.
 * Filtered listings and search results stay crawlable, so crawlers can read their `noindex` (spec 03).
 * A robots rule matches every path starting with it, and Magento owns the rest of the URL space, so a
 * page is matched exactly (`$`), with a query (`?`) and below it (`/`): `/cart` must not close
 * `/cartoon-t-shirt`.
 */
const PRIVATE_PAGES = [
  "/account",
  "/cart",
  "/checkout",
  "/forgot-password",
  "/register",
  "/sign-in",
  "/signed-out",
];

/** Folders whose every path is code-owned. */
const PRIVATE_FOLDERS = ["/customer/", "/editor/", "/newsletter/", "/sales/", "/shipping/"];

const DISALLOW = [
  ...PRIVATE_PAGES.flatMap((page) => [`${page}$`, `${page}?`, `${page}/`]),
  ...PRIVATE_FOLDERS,
];

/**
 * Crawlers are welcome only on production, at the canonical host: previews, staging, local runs and
 * a production deployment reached under another host name are closed.
 */
export function crawlersWelcome(
  deployment: Deployment,
  storefrontOrigin: string,
  host: string | null,
): boolean {
  if (deployment !== "production" || host === null) return false;
  return new URL(storefrontOrigin).host === host.trim().toLowerCase();
}

export function robotsTxt(welcome: boolean, storefrontOrigin: string): string {
  if (!welcome) return "User-agent: *\nDisallow: /\n";
  const disallow = DISALLOW.map((path) => `Disallow: ${path}`).join("\n");
  const sitemap = new URL("/sitemap.xml", storefrontOrigin).href;
  return `User-agent: *\n${disallow}\n\nSitemap: ${sitemap}\n`;
}
