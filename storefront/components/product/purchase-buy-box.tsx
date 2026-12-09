"use client";

import { BuyBoxView } from "@/components/product/buy-box-view";
import { purchaseStock, useChoice } from "@/components/product/purchase-choice";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import { bundleItem, downloadableItem, groupedItem } from "@/lib/cart/buy-item";
import type { AddedProduct, BuyItem } from "@/lib/cart/types";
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
  bundle: "product.chooseBundle",
  grouped: "product.chooseQuantity",
  downloadable: "product.chooseLinks",
};

/**
 * The buy box of a bundle, grouped or downloadable product (spec 03, section 4.1; P5-8): D-073's
 * `BuyBoxView` with what the choice allows, as the `ProductType-*` boards draw it. The stock badge
 * is the product's own until the choice is complete, then that of what is chosen; while the choice
 * is incomplete the button is disabled and the line under it says what is missing. A bundle's
 * button adds the set, with a quantity for the whole set; a grouped product's children carry their
 * own quantities and a downloadable product is bought once, so neither has a stepper. `stock` is
 * null in the hole's fallback, before stock is read.
 */
export function PurchaseBuyBox({
  options,
  stock,
  product,
}: {
  options: ChoiceOptions;
  stock: ProductStock | null;
  product: AddedProduct;
}) {
  const t = useTranslator();
  const locale = useLocale();
  const [choice] = useChoice<unknown>();
  const entry = purchaseStock(stock);
  const state = purchaseState(options, choice, entry);
  // The same stock as the state's, so a child the state skips as sold out is never in the item.
  const soldOut = (sku: string) => (entry ? !(entry.bySku.get(sku)?.inStock ?? false) : false);
  const item = state.kind === "ready" ? buyItem(options, choice, product, soldOut) : null;
  const hint =
    state.kind === "quantity"
      ? t(
          options.kind === "bundle"
            ? "product.quantityInvalidBundle"
            : "product.quantityInvalidGrouped",
          { max: formatNumber(MAX_QUANTITY, locale) },
        )
      : state.kind === "choose"
        ? t(CHOOSE_HINT[options.kind])
        : undefined;
  return (
    <BuyBoxView
      stock={state.kind === "ready" ? state.stock : (entry?.own ?? null)}
      locale={locale}
      t={t}
      item={item}
      stepper={options.kind === "bundle"}
      label={options.kind === "bundle" ? t("product.addSetToCart") : undefined}
      note={hint}
      reserveNote
    />
  );
}

function purchaseState(
  options: ChoiceOptions,
  choice: unknown,
  entry: ReturnType<typeof purchaseStock>,
): PurchaseState {
  switch (options.kind) {
    case "bundle":
      return bundleState(options, choice as BundleChoice, entry);
    case "grouped":
      return groupedState(options, choice as GroupedChoice, entry);
    case "downloadable":
      return downloadableState(options, choice as DownloadableChoice, entry);
  }
}

function buyItem(
  options: ChoiceOptions,
  choice: unknown,
  product: AddedProduct,
  soldOut: (sku: string) => boolean,
): BuyItem | null {
  switch (options.kind) {
    case "bundle":
      return bundleItem(product, options, choice as BundleChoice);
    case "grouped":
      return groupedItem(product, options, choice as GroupedChoice, soldOut);
    case "downloadable":
      return downloadableItem(product, options, choice as DownloadableChoice);
  }
}
