import type { StoreConfigQuery } from "@/lib/graphql/graphql";
import type { StoreConfig } from "@/lib/store/types";

export type StoreConfigResult = StoreConfigQuery;

export class StoreConfigError extends Error {
  override name = "StoreConfigError";
}

const CURRENCY = /^[A-Z]{3}$/;

/** Magento's `en_US` (or `sr_Latn_RS`) as a canonical BCP 47 tag; null when it is not one. */
export function bcp47Locale(magentoLocale: string): string | null {
  if (!/^[A-Za-z0-9]+(_[A-Za-z0-9]+)*$/.test(magentoLocale)) return null;
  try {
    return Intl.getCanonicalLocales(magentoLocale.replaceAll("_", "-"))[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Checks Magento's answer; a store without a valid locale or currency is a configuration error.
 * Magento returns prices in the `Content-Currency` the client sends (`STORE_CURRENCY`, D-045), so a
 * display currency other than that one would label those prices with the wrong symbol.
 */
export function toStoreConfig(result: StoreConfigResult, requestCurrency: string): StoreConfig {
  const raw = result.storeConfig;
  if (!raw) throw new StoreConfigError("Magento returned no storeConfig");
  const locale = raw.locale === null ? null : bcp47Locale(raw.locale);
  if (!locale) throw new StoreConfigError(`Invalid store locale: ${JSON.stringify(raw.locale)}`);
  const currency = raw.default_display_currency_code;
  if (!currency || !CURRENCY.test(currency)) {
    throw new StoreConfigError(`Invalid display currency: ${JSON.stringify(currency)}`);
  }
  if (currency !== requestCurrency) {
    throw new StoreConfigError(
      `The store's display currency ${currency} is not STORE_CURRENCY ${requestCurrency}`,
    );
  }
  const baseCurrency = raw.base_currency_code;
  if (!baseCurrency || !CURRENCY.test(baseCurrency)) {
    throw new StoreConfigError(`Invalid base currency: ${JSON.stringify(baseCurrency)}`);
  }
  const name = raw.logo_alt?.trim() || raw.store_name?.trim() || null;
  const seo = {
    defaultTitle: raw.default_title?.trim() || null,
    titlePrefix: raw.title_prefix?.trim() || null,
    titleSuffix: raw.title_suffix?.trim() || null,
    defaultDescription: raw.default_description?.trim() || null,
  };
  const homePage = homePageIdentifier(raw.cms_home_page);
  return { locale, currency, baseCurrency, name, homePage, seo };
}

/**
 * The home page's identifier from `web/default/cms_home_page`. When two pages share an identifier,
 * Magento saves `<identifier>|<page id>`; the identifier is what comes before the last `|` (the
 * page is read in the request's store, which shows one of them).
 */
export function homePageIdentifier(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  const bar = trimmed.lastIndexOf("|");
  return (bar > 0 ? trimmed.slice(0, bar).trim() : trimmed) || null;
}
