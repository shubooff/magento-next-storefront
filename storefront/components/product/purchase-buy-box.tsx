"use client";

import { BuyBoxView } from "@/components/product/buy-box-view";
import { purchaseStock, useChoice } from "@/components/product/purchase-choice";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import {
  bundleState,
  downloadableState,
  groupedState,
  MAX_QUANTITY,
} from "@/lib/catalog/product-choice";
import type {
  BundleChoice,
  DownloadableChoice,
  GroupedChoice,
  PurchaseState,
} from "@/lib/catalog/product-choice";
import type {
  BundleOptions,
  DownloadableOptions,
  GroupedOptions,
  ProductStock,
} from "@/lib/catalog/types";
import { formatNumber } from "@/lib/format/number";
import type { ClientMessageKey } from "@/lib/i18n/translate";

type ChoiceOptions = BundleOptions | GroupedOptions | DownloadableOptions;

const CHOOSE_HINT: Record<ChoiceOptions["kind"], ClientMessageKey> = {
  bundle: "product.chooseOptions",
  grouped: "product.chooseQuantity",
  downloadable: "product.chooseLinks",
};

/**
 * The buy box of a bundle, grouped or downloadable product (spec 03, section 4.1): D-073's
 * `BuyBoxView` with what the choice allows. Until the choice is complete it asks for it, with the
 * button disabled; once it is, the state of what is chosen from the stock hole's entry. `stock` is
 * null in the hole's fallback, before stock is read.
 */
export function PurchaseBuyBox({
  options,
  stock,
}: {
  options: ChoiceOptions;
  stock: ProductStock | null;
}) {
  const t = useTranslator();
  const locale = useLocale();
  const state = usePurchaseState(options, stock);
  if (state.kind === "ready") return <BuyBoxView stock={state.stock} locale={locale} t={t} />;
  const hint =
    state.kind === "quantity"
      ? t(
          options.kind === "bundle"
            ? "product.quantityInvalidBundle"
            : "product.quantityInvalidGrouped",
          { max: formatNumber(MAX_QUANTITY, locale) },
        )
      : t(CHOOSE_HINT[options.kind]);
  return <BuyBoxView stock={null} locale={locale} t={t} hint={hint} />;
}

function usePurchaseState(options: ChoiceOptions, stock: ProductStock | null): PurchaseState {
  const [choice] = useChoice<unknown>();
  const entry = purchaseStock(stock);
  switch (options.kind) {
    case "bundle":
      return bundleState(options, choice as BundleChoice, entry);
    case "grouped":
      return groupedState(options, choice as GroupedChoice, entry);
    case "downloadable":
      return downloadableState(options, choice as DownloadableChoice, entry);
  }
}
