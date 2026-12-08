import { ProductPriceView } from "@/components/product/product-price-view";
import { VariantPrice } from "@/components/product/variant-price";
import type { PriceDisplay } from "@/components/product/product-price-view";
import { getProductPrices } from "@/lib/catalog/server";
import type { ProductType } from "@/lib/catalog/types";
import { translator } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";
import { getStoreConfig } from "@/lib/store/server";

const DISPLAY: Partial<Record<ProductType, PriceDisplay>> = {
  bundle: "range",
  downloadable: "range",
  grouped: "from",
};

/**
 * The product's guest price from `getProductPrices` (spec 03, section 4). A configurable product's
 * price follows the chosen variant from the price map in the page. Rendered inside a hole: its own
 * Magento call, so a failure degrades only the price (spec 00, rule 21).
 */
export async function ProductPrice({
  store,
  sku,
  type,
}: {
  store: StoreContext;
  sku: string;
  type: ProductType;
}) {
  const [prices, config] = await Promise.all([getProductPrices(store, sku), getStoreConfig(store)]);
  const money = { locale: config.locale, currency: config.currency };
  if (prices.variants.length > 0) return <VariantPrice prices={prices} money={money} />;
  return (
    <ProductPriceView
      prices={prices}
      money={money}
      t={translator(config.locale)}
      display={priceDisplay(type)}
    />
  );
}

/** How a product type's price is written, which its placeholder knows before the price. */
export function priceDisplay(type: ProductType): PriceDisplay {
  return DISPLAY[type] ?? "auto";
}
