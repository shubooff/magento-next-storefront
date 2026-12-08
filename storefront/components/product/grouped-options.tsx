"use client";

import { Image } from "@/components/ui/image";

import { QuantityStepper } from "@/components/cart/quantity-stepper";
import { SoldOutMark } from "@/components/product/option-parts";
import { useChildSoldOut, useChoice } from "@/components/product/purchase-choice";
import { useTranslator } from "@/components/shell/locale-provider";
import { MAX_QUANTITY, parseGroupedQuantity } from "@/lib/catalog/product-choice";
import type { GroupedChoice } from "@/lib/catalog/product-choice";
import type { GroupedOptions, TierPrice, VariantPrice } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format/money";
import type { MoneyFormat } from "@/lib/format/money";
import { formatNumber } from "@/lib/format/number";
import type { ClientTranslate } from "@/lib/i18n/translate";

/**
 * A grouped product's children (spec 03, section 4.1; the grouped board): each with its thumbnail,
 * its own price as Magento gives it (the design system's Price at its `sm` size), its stock state
 * and a quantity stepper from 0. A sold-out child's stepper is disabled at 0. `prices` is null
 * until the price entry is read.
 */
export function GroupedOptionsForm({
  options,
  prices,
  money,
}: {
  options: GroupedOptions;
  prices: readonly VariantPrice[] | null;
  money: MoneyFormat | null;
}) {
  const t = useTranslator();
  const [choice, setChoice] = useChoice<GroupedChoice>();
  const soldOut = useChildSoldOut();
  return (
    <ul data-slot="product-options" data-kind="grouped" className="border-t">
      {options.children.map((child) => {
        const price = prices?.find((entry) => entry.sku === child.sku);
        const out = soldOut(child.sku);
        return (
          <li
            key={child.sku}
            data-slot="grouped-child"
            data-sku={child.sku}
            data-state={out ? "sold-out" : "available"}
            className="grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3 border-b py-3"
          >
            <div data-slot="grouped-child-image" className="aspect-4/5 overflow-hidden bg-muted">
              {child.image && (
                <Image
                  src={child.image.url}
                  alt={child.image.label}
                  width={56}
                  height={70}
                  className="size-full object-cover"
                />
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-medium wrap-label">{child.name}</span>
              {price && money && (
                <p
                  data-slot="option-price"
                  className="figure flex flex-wrap items-baseline gap-x-2 gap-y-1"
                >
                  <data
                    value={price.final}
                    className="text-xs leading-[14px] font-medium text-foreground"
                  >
                    {formatMoney(price.final, money)}
                  </data>
                  {price.regular > price.final && (
                    <s className="text-xs leading-[14px] text-muted-foreground decoration-1">
                      <span className="sr-only">{t("product.regularPrice")} </span>
                      {formatMoney(price.regular, money)}
                    </s>
                  )}
                </p>
              )}
              {price && money && price.tiers[0] && (
                <TierLine tier={price.tiers[0]} money={money} t={t} />
              )}
              <SoldOutMark soldOut={out} t={t} />
            </div>
            <QuantityStepper
              value={out ? 0 : (parseGroupedQuantity(choice[child.sku] ?? "") ?? 0)}
              min={0}
              max={MAX_QUANTITY}
              disabled={out === true}
              onChange={(quantity) =>
                setChoice((current) => ({ ...current, [child.sku]: String(quantity) }))
              }
              label={t("product.quantityOf", { name: child.name })}
              decreaseLabel={t("product.stepDown")}
              increaseLabel={t("product.stepUp")}
            />
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A child's first quantity discount, as the grouped board draws it: "Buy 3 or more for $15.30
 * each, save 15%" in the success colour, Magento's tier price as it is (#243). Without Magento's
 * percentage, the line stops after the price.
 */
function TierLine({ tier, money, t }: { tier: TierPrice; money: MoneyFormat; t: ClientTranslate }) {
  const quantity = formatNumber(tier.quantity, money.locale);
  const price = formatMoney(tier.price, money);
  return (
    <span data-slot="tier-price" className="text-xs leading-4 text-success">
      {tier.percentOff != null && tier.percentOff > 0
        ? t("product.tierChild", {
            quantity,
            price,
            percent: formatNumber(tier.percentOff, money.locale),
          })
        : t("product.tierPrice", { quantity, price })}
    </span>
  );
}
