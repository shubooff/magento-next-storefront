"use client";

import { Suspense } from "react";
import type { ReactNode } from "react";

import { ProductPriceView } from "@/components/product/product-price-view";
import { useSelectedVariant } from "@/components/product/product-selection";
import { useTranslator } from "@/components/shell/locale-provider";
import type { ProductPrices } from "@/lib/catalog/types";
import type { MoneyFormat } from "@/lib/format/money";

/**
 * A configurable product's price (spec 03, section 4): the product's range until every option is
 * chosen, then the chosen variant's own price, both Magento's values from the price map already
 * in the page, so choosing makes no request. It reads the selection from the URL, so it sits in
 * its own Suspense boundary, whose fallback is the range.
 */
export function VariantPrice({ prices, money }: { prices: ProductPrices; money: MoneyFormat }) {
  const t = useTranslator();
  const range = <ProductPriceView prices={prices} money={money} t={t} />;
  return (
    <Suspense fallback={range}>
      <SelectedPrice prices={prices} money={money} fallback={range} />
    </Suspense>
  );
}

function SelectedPrice({
  prices,
  money,
  fallback,
}: {
  prices: ProductPrices;
  money: MoneyFormat;
  fallback: ReactNode;
}) {
  const t = useTranslator();
  const variant = useSelectedVariant();
  const price = variant ? prices.variants.find((entry) => entry.sku === variant.sku) : undefined;
  if (!price) return fallback;
  return (
    <ProductPriceView
      prices={{
        minimum: price.final,
        maximum: price.final,
        regular: price.regular,
        tiers: price.tiers,
      }}
      money={money}
      t={t}
    />
  );
}
