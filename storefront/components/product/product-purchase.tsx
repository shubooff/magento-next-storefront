import { InfoIcon } from "lucide-react";

import { Link } from "@/components/ui/link";

import { BuyBoxView } from "@/components/product/buy-box-view";
import { OptionPicker } from "@/components/product/option-picker";
import { PricedOptions } from "@/components/product/priced-options";
import {
  ChoiceStockBox,
  ProductStockBox,
  VariantStockBox,
} from "@/components/product/product-stock";
import { PurchaseBuyBox } from "@/components/product/purchase-buy-box";
import { PurchaseChoiceProvider } from "@/components/product/purchase-choice";
import { PurchaseOptionsForm } from "@/components/product/purchase-options-form";
import { VariantBuyBox } from "@/components/product/variant-buy-box";
import { Hole } from "@/components/shell/hole";
import {
  initialBundleChoice,
  initialDownloadableChoice,
  initialGroupedChoice,
} from "@/lib/catalog/product-choice";
import type {
  BundleOptions,
  DownloadableOptions,
  GroupedOptions,
  Product,
} from "@/lib/catalog/types";
import type { AddedProduct, BuyItem } from "@/lib/cart/types";
import type { Translate } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";

type ChoiceOptions = BundleOptions | GroupedOptions | DownloadableOptions;

/**
 * The buy box below the price, by type (spec 03, sections 4 and 4.1): a simple or virtual
 * product's buy box; a configurable product's option picker above its buy box; a bundle, grouped
 * or downloadable product's option form above its buy box; otherwise the "not available online"
 * state instead of a form that could not work. The buy box's state comes from the stock hole;
 * until it resolves, the shell shows the neutral, disabled buy box.
 */
export function ProductPurchase({
  store,
  product,
  locale,
  t,
}: {
  store: StoreContext;
  product: Product;
  locale: string;
  t: Translate;
}) {
  if (product.type === "simple" || product.type === "virtual") {
    return (
      <Hole fallback={<BuyBoxView stock={null} locale={locale} t={t} />}>
        <ProductStockBox
          store={store}
          sku={product.sku}
          locale={locale}
          item={simpleItem(product)}
        />
      </Hole>
    );
  }
  const options = product.options;
  // The catalogue's last word on stock, only to keep a line for the sold-out note (spec 03, 4).
  const reserveNote = product.stockStatus === "out-of-stock";
  if (product.type === "configurable" && options?.kind === "configurable") {
    // Without an option the shopper could choose, no variant can be named.
    if (options.options.length === 0) return <NotAvailableOnline t={t} />;
    return (
      <>
        <OptionPicker />
        <Hole fallback={<VariantBuyBox variants={null} reserveNote={reserveNote} />}>
          <VariantStockBox
            store={store}
            sku={product.sku}
            reserveNote={reserveNote}
            product={cartProduct(product)}
          />
        </Hole>
      </>
    );
  }
  if (
    options &&
    options.kind !== "configurable" &&
    options.kind === product.type &&
    hasChoices(options)
  ) {
    return (
      <PurchaseChoiceProvider initial={initialChoice(options)}>
        <Hole fallback={<PurchaseOptionsForm options={options} prices={null} money={null} />}>
          <PricedOptions store={store} sku={product.sku} options={options} />
        </Hole>
        <Hole
          fallback={
            <PurchaseBuyBox options={options} stock={null} product={cartProduct(product)} />
          }
        >
          <ChoiceStockBox
            store={store}
            sku={product.sku}
            options={options}
            product={cartProduct(product)}
          />
        </Hole>
      </PurchaseChoiceProvider>
    );
  }
  return <NotAvailableOnline t={t} />;
}

/** What a cart line shows of the product before Magento answers (D-087). */
export function cartProduct(product: Product): AddedProduct {
  return {
    sku: product.sku,
    variantSku: null,
    name: product.name,
    urlKey: product.urlKey,
    image: product.image,
    options: [],
  };
}

function simpleItem(product: Product): BuyItem {
  return { input: { kind: "simple", sku: product.sku }, product: cartProduct(product) };
}

/** Whether Magento answered anything to choose: a product without it cannot be ordered here. */
function hasChoices(options: ChoiceOptions): boolean {
  switch (options.kind) {
    case "bundle":
      return options.items.length > 0;
    case "grouped":
      return options.children.length > 0;
    case "downloadable":
      return options.links.length > 0;
  }
}

export function initialChoice(options: ChoiceOptions): unknown {
  switch (options.kind) {
    case "bundle":
      return initialBundleChoice(options);
    case "grouped":
      return initialGroupedChoice(options);
    case "downloadable":
      return initialDownloadableChoice();
  }
}

function NotAvailableOnline({ t }: { t: Translate }) {
  return (
    <div
      data-slot="not-available-online"
      role="status"
      className="flex items-start gap-2.5 border bg-card p-3.5 text-sm text-card-foreground"
    >
      <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{t("product.notAvailable")}</p>
        <p className="text-muted-foreground">{t("product.notAvailableBody")}</p>
        <Link
          href="/contact"
          className="w-fit text-foreground underline underline-offset-3 hover:decoration-2"
        >
          {t("product.contactUs")}
        </Link>
      </div>
    </div>
  );
}
