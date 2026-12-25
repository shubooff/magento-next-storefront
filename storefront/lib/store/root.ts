import { notFound, unstable_rethrow } from "next/navigation";
import { store as storeParam } from "next/root-params";
import { cache } from "react";

import type { MoneyFormat } from "@/lib/format/money";
import { FALLBACK_LOCALE } from "@/lib/i18n/messages";
import { storeCodes, storeFromCode } from "@/lib/store/request";
import type { StoreContext } from "@/lib/store/request";
import { getChromeConfig } from "@/lib/store/server";
import type { StoreSeo } from "@/lib/store/types";

/**
 * The store of the page being rendered, from the `[store]` root segment (server components only).
 * A segment that is no store is a 404, for a path that reaches the router without the proxy (the
 * proxy answers file paths that are not the app's itself; #195, D-072).
 */
export async function storeFromRootParams(): Promise<StoreContext> {
  const code = await storeParam();
  if (!storeCodes.includes(code)) notFound();
  return storeFromCode(code);
}

/**
 * What every page's chrome needs from the store config: its locale, the shop's name and the title
 * and description defaults of its metadata; and how it writes money, for what a page draws in place
 * (null when the config cannot be read: there is no currency to fall back to).
 */
export type StoreChrome = {
  readonly locale: string;
  readonly name: string | null;
  readonly seo: StoreSeo;
  readonly money: MoneyFormat | null;
};

const NO_SEO: StoreSeo = {
  defaultTitle: null,
  titlePrefix: null,
  titleSuffix: null,
  defaultDescription: null,
};

/**
 * The store's locale and name for the layouts and the not-found pages, which every page sits
 * under: when the store config cannot be read, they fall back to the English catalogue and no
 * name rather than fail every page (spec 00, rule 21).
 */
export function storeChrome(store: StoreContext): Promise<StoreChrome> {
  return chromeOnce(store.code);
}

// Once per request and store: a failed cached read is not stored, so each caller would otherwise
// ask Magento and log again. Keyed by the code, as each caller builds its own StoreContext.
const chromeOnce = cache(async (code: string): Promise<StoreChrome> => {
  const store = storeFromCode(code);
  try {
    // null: Magento could not be read (getChromeConfig logged it and keeps the fallback briefly).
    const config = await getChromeConfig(store);
    if (config === null) return { locale: FALLBACK_LOCALE, name: null, seo: NO_SEO, money: null };
    const { locale, name, seo, currency } = config;
    return { locale, name, seo, money: { locale, currency } };
  } catch (error) {
    unstable_rethrow(error);
    console.error("Store config unavailable; using the fallback locale", {
      store: store.code,
      error,
    });
    return { locale: FALLBACK_LOCALE, name: null, seo: NO_SEO, money: null };
  }
});

/** The store's locale, or the English catalogue's when the store config cannot be read. */
export async function storeLocale(store: StoreContext): Promise<string> {
  return (await storeChrome(store)).locale;
}
