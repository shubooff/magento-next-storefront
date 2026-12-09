import { BuyBoxView } from "@/components/product/buy-box-view";
import { PublishStock } from "@/components/product/product-selection";
import { PurchaseBuyBox } from "@/components/product/purchase-buy-box";
import { VariantBuyBox } from "@/components/product/variant-buy-box";
import { getProductStock } from "@/lib/catalog/server";
import type { AddedProduct, BuyItem } from "@/lib/cart/types";
import type { BundleOptions, DownloadableOptions, GroupedOptions } from "@/lib/catalog/types";
import { translator } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";

/**
 * The product page's stock hole (spec 03, section 4): the buy button's state and the stock label
 * from `getProductStock`, read at request time because its lifetime is too short to prerender.
 * Its fallback is the neutral, disabled buy box that the static shell shows (`BuyBoxView` without
 * stock), and a failure replaces only this region (spec 00, rule 21).
 */
export async function ProductStockBox({
  store,
  sku,
  locale,
  item,
}: {
  store: StoreContext;
  sku: string;
  locale: string;
  item: BuyItem;
}) {
  const stock = await getProductStock(store, sku);
  return <BuyBoxView stock={stock} locale={locale} t={translator(locale)} item={item} />;
}

/**
 * The stock hole of a configurable product: the variants' stock goes to the selection provider,
 * for the option picker's sold-out labels, and the buy box shows the chosen variant's state.
 */
export async function VariantStockBox({
  store,
  sku,
  reserveNote,
  product,
}: {
  store: StoreContext;
  sku: string;
  reserveNote: boolean;
  product: AddedProduct;
}) {
  const { variants, inStock } = await getProductStock(store, sku);
  return (
    <>
      <PublishStock variants={variants} />
      <VariantBuyBox
        variants={variants}
        inStock={inStock}
        reserveNote={reserveNote}
        product={product}
      />
    </>
  );
}

/**
 * The stock hole of a bundle, grouped or downloadable product: a grouped product's children or a
 * bundle's selections go to the selection provider, for the option form's sold-out labels, and
 * the buy box shows what the shopper's choice allows.
 */
export async function ChoiceStockBox({
  store,
  sku,
  options,
  product,
}: {
  store: StoreContext;
  sku: string;
  options: BundleOptions | GroupedOptions | DownloadableOptions;
  product: AddedProduct;
}) {
  const stock = await getProductStock(store, sku);
  return (
    <>
      <PublishStock variants={stock.children} />
      <PurchaseBuyBox options={options} stock={stock} product={product} />
    </>
  );
}
