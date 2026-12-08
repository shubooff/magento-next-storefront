import { cacheLife } from "next/cache";

import { orThrow, settle, settleOr } from "@/lib/cache/failure";
import type { Settled } from "@/lib/cache/failure";
import { tagConfig } from "@/lib/cache/tags";
import { fetchAddressForm, fetchStoreConfig } from "@/lib/store/operations";
import type { StoreContext } from "@/lib/store/request";
import type { AddressFormConfig, StoreConfig } from "@/lib/store/types";

export async function getStoreConfig(store: StoreContext): Promise<StoreConfig> {
  return orThrow(await cachedStoreConfig(store));
}

async function cachedStoreConfig(store: StoreContext): Promise<Settled<StoreConfig>> {
  "use cache: remote";
  cacheLife("config");
  tagConfig(store);
  return settle(fetchStoreConfig(store));
}

/**
 * The store config for the chrome every page sits under (`storeChrome`): null when Magento cannot be
 * read, kept briefly, so the layouts still prerender with their fallback (spec 00, rule 21; D-077).
 */
export async function getChromeConfig(store: StoreContext): Promise<StoreConfig | null> {
  "use cache: remote";
  cacheLife("config");
  tagConfig(store);
  return settleOr(fetchStoreConfig(store), null);
}

/** The address form's settings (spec 05 section 5; P6-5 builds the checkout's form). */
export async function getAddressForm(store: StoreContext): Promise<AddressFormConfig> {
  return orThrow(await cachedAddressForm(store));
}

async function cachedAddressForm(store: StoreContext): Promise<Settled<AddressFormConfig>> {
  "use cache: remote";
  cacheLife("config");
  tagConfig(store);
  return settle(fetchAddressForm(store));
}
