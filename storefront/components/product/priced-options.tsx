import { unstable_rethrow } from "next/navigation";

import { CustomOptionsForm } from "@/components/product/custom-options-form";
import { PurchaseOptionsForm } from "@/components/product/purchase-options-form";
import { getProductPrices } from "@/lib/catalog/server";
import type { BundleOptions, DownloadableOptions, GroupedOptions } from "@/lib/catalog/types";
import type { StoreContext } from "@/lib/store/request";
import { getStoreConfig } from "@/lib/store/server";

/**
 * A bundle, grouped or downloadable product's option form with the prices Magento lists for its
 * options, from the price entry (prerendered, so in the static shell). A failed price read shows
 * the form without them rather than losing the options (spec 00, rule 21).
 */
export async function PricedOptions({
  store,
  sku,
  options,
}: {
  store: StoreContext;
  sku: string;
  options: BundleOptions | GroupedOptions | DownloadableOptions;
}) {
  const priced = await listedPrices(store, sku);
  return (
    <PurchaseOptionsForm
      options={options}
      prices={priced?.prices ?? null}
      money={priced?.money ?? null}
    />
  );
}

/**
 * A product's custom options with the prices Magento lists for them (D-150), from the price entry
 * like a bundle's: a failed price read shows them without.
 */
export async function PricedCustomOptions({ store, sku }: { store: StoreContext; sku: string }) {
  const priced = await listedPrices(store, sku);
  return (
    <CustomOptionsForm prices={priced?.prices.options ?? null} money={priced?.money ?? null} />
  );
}

async function listedPrices(store: StoreContext, sku: string) {
  try {
    const [prices, config] = await Promise.all([
      getProductPrices(store, sku),
      getStoreConfig(store),
    ]);
    return {
      prices: { children: prices.children, options: prices.options },
      money: { locale: config.locale, currency: config.currency },
    };
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}
