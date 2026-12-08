"use client";

import { Image } from "@/components/ui/image";

import { QuantityField, SoldOutMark } from "@/components/product/option-parts";
import { useChildSoldOut, useChoice } from "@/components/product/purchase-choice";
import { useTranslator } from "@/components/shell/locale-provider";
import type { GroupedChoice } from "@/lib/catalog/product-choice";
import type { GroupedOptions, TierPrice, VariantPrice } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format/money";
import type { MoneyFormat } from "@/lib/format/money";
import { formatNumber } from "@/lib/format/number";
import type { ClientTranslate } from "@/lib/i18n/translate";

/**
 * A grouped product's children (spec 03, section 4.1): each with its thumbnail, its own price as
 * Magento gives it, its stock state and a quantity field. A sold-out child's field is disabled.
 * `prices` is null until the price entry is read.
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
    <ul data-slot="product-options" data-kind="grouped" className="flex flex-col divide-y border-y">
      {options.children.map((child) => {
        const price = prices?.find((entry) => entry.sku === child.sku);
        const out = soldOut(child.sku);
        return (
          <li
            key={child.sku}
            data-slot="grouped-child"
            data-sku={child.sku}
            data-state={out ? "sold-out" : "available"}
            className="flex items-center gap-3 py-3"
          >
            <div className="size-14 shrink-0 overflow-hidden rounded-md bg-muted">
              {child.image && (
                <Image
                  src={child.image.url}
                  alt={child.image.label}
                  width={56}
                  height={56}
                  className="size-full object-cover"
                />
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
              <span className="font-medium wrap-label">{child.name}</span>
              {price && money && (
                <span data-slot="option-price" className="flex items-baseline gap-2">
                  <data value={price.final}>{formatMoney(price.final, money)}</data>
                  {price.regular > price.final && (
                    <s className="text-muted-foreground">
                      <span className="sr-only">{t("product.regularPrice")} </span>
                      {formatMoney(price.regular, money)}
                    </s>
                  )}
                </span>
              )}
              {price && money && price.tiers[0] && (
                <TierLine tier={price.tiers[0]} money={money} t={t} />
              )}
              <SoldOutMark soldOut={out} t={t} />
            </div>
            <QuantityField
              label={t("product.quantityOf", { name: child.name })}
              value={out ? "0" : (choice[child.sku] ?? "")}
              min={0}
              disabled={out === true}
              onChange={(text) => setChoice((current) => ({ ...current, [child.sku]: text }))}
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
    <span data-slot="tier-price" className="text-xs text-success">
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
