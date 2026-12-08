"use client";

import { Suspense, useMemo } from "react";

import { BuyBoxView } from "@/components/product/buy-box-view";
import { useConfigurableOptions, useSelectedVariant } from "@/components/product/product-selection";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import { variantItem } from "@/lib/cart/buy-item";
import type { AddedProduct } from "@/lib/cart/types";
import type { StockState, VariantStock } from "@/lib/catalog/types";

const SOLD_OUT: StockState = { inStock: false, onlyLeft: null };

/**
 * A configurable product's buy box (spec 03, section 4): the chosen variant's stock state from
 * the stock hole's entry, or the neutral box asking for the options until every option is chosen.
 * When Magento reports the product itself sold out (`inStock` false), nothing is left to choose:
 * the box says so instead (the canvas's sold-out board; its copy names the options, "Every
 * colour and size", which Magento's labels cannot be turned into reliably in every language). `variants` and `inStock` are null in the hole's fallback, before stock is read.
 * `reserveNote` (the catalogue last saw the product sold out) keeps a line for that note in every
 * state, so the box does not move when stock arrives. It reads the selection from the URL, so it sits in its own
 * Suspense boundary, whose fallback is the box with nothing chosen.
 */
export function VariantBuyBox({
  variants,
  inStock = null,
  reserveNote = false,
  product = null,
}: {
  variants: readonly VariantStock[] | null;
  inStock?: boolean | null;
  reserveNote?: boolean;
  /** What the cart line shows of the product; null in the hole's fallback. */
  product?: AddedProduct | null;
}) {
  const t = useTranslator();
  const locale = useLocale();
  return (
    <Suspense
      fallback={
        <BuyBoxView
          stock={null}
          locale={locale}
          t={t}
          hint={t("product.chooseOptions")}
          reserveNote={reserveNote}
        />
      }
    >
      <SelectedVariantBuyBox
        variants={variants}
        inStock={inStock}
        reserveNote={reserveNote}
        product={product}
      />
    </Suspense>
  );
}

function SelectedVariantBuyBox({
  variants,
  inStock,
  reserveNote,
  product,
}: {
  variants: readonly VariantStock[] | null;
  inStock: boolean | null;
  reserveNote: boolean;
  product: AddedProduct | null;
}) {
  const t = useTranslator();
  const locale = useLocale();
  const variant = useSelectedVariant();
  const options = useConfigurableOptions();
  const item = useMemo(
    () => (product && options && variant ? variantItem(product, options, variant) : null),
    [product, options, variant],
  );
  const bySku = useMemo(
    () => new Map((variants ?? []).map((entry) => [entry.sku, entry])),
    [variants],
  );
  if (!variant) {
    if (inStock === false) {
      return (
        <BuyBoxView
          stock={SOLD_OUT}
          locale={locale}
          t={t}
          note={t("product.allSoldOut")}
          reserveNote
        />
      );
    }
    return (
      <BuyBoxView
        stock={null}
        locale={locale}
        t={t}
        hint={t("product.chooseOptions")}
        reserveNote={reserveNote}
      />
    );
  }
  // A variant the stock entry does not list counts as sold out, as anything Magento does not
  // report in stock does (D-073); null `variants` is the hole's fallback, before stock is read.
  const stock = variants === null ? null : (bySku.get(variant.sku) ?? SOLD_OUT);
  return <BuyBoxView stock={stock} locale={locale} t={t} reserveNote={reserveNote} item={item} />;
}
