import { unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";

import { env } from "@/lib/config/env";
import type { SiteSeo } from "@/lib/seo/metadata";
import type { StoreContext } from "@/lib/store/request";
import { storeChrome } from "@/lib/store/root";

/**
 * The store's part of every page's metadata, from its cached config: the storefront's origin, the
 * locale, the shop's name and Magento's title and description defaults. It never throws: without
 * the store config it has no name and no defaults (spec 00, rule 21).
 */
export async function siteSeo(store: StoreContext): Promise<SiteSeo> {
  const { locale, name, seo } = await storeChrome(store);
  return { origin: env.storefrontOrigin, locale, name, seo };
}

/**
 * A page's metadata, or none when its cached read fails: a Magento failure degrades the page's
 * region, not the page (spec 00, rule 21), and its metadata then falls back to the store's. Not
 * found and Next.js's own signals pass through.
 */
export async function metadataOrNone(read: () => Promise<Metadata>): Promise<Metadata> {
  try {
    return await read();
  } catch (error) {
    unstable_rethrow(error);
    return {};
  }
}
