import { cn } from "cn";

import { badgeVariants } from "@/components/ui/badge-variants";
import { Placeholder } from "@/components/ui/placeholder";
import type { TilePrice as TilePriceValue } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format/money";
import type { MoneyFormat } from "@/lib/format/money";
import { formatNumber } from "@/lib/format/number";
import type { Translate } from "@/lib/i18n/messages";

/**
 * The width of a price's placeholder: its digits, two decimals and a sign ("$59.00" is 6). Never one
 * width for all: on a phone a bar wider than its price sends the discount badge to a second line,
 * which the price then takes back.
 */
function figureChars(amount: number): number {
  return amount.toFixed(2).length + 1;
}

/** Magento's percentage as the nearest whole number; 100 only for a product that is free. */
function wholePercent(percent: number): number {
  return percent < 100 ? Math.min(99, Math.round(percent)) : 100;
}

/**
 * A tile's guest price, Magento's values as they are: "From" when variants or options differ in
 * price, and otherwise the regular price struck through when the price is reduced. A "From" price
 * strikes nothing through: for a configurable product Magento's `minimum_price.regular_price` is
 * the lowest regular price of any variant, not that of the variant selling at the lowest price.
 * After a struck price comes Magento's discount as a badge ("−40 %"), its decimals not shown.
 * Drawn as the design system's Price at its `md` size (`nl-price--md`): figures in the mono face on
 * an 18 px line, the "From" in the sans face, 8 px apart. Without `money` (the store config not
 * read yet) the figures are placeholders and the rest is drawn from Magento's values (D-113).
 */
export function TilePrice({
  price,
  money,
  t,
  className,
}: {
  price: TilePriceValue;
  money: MoneyFormat | null;
  t: Translate;
  className?: string;
}) {
  const range = price.maximum > price.minimum;
  const reduced = !range && price.regular > price.minimum;
  const percent = reduced ? wholePercent(price.percentOff ?? 0) : 0;
  return (
    <p
      className={cn("figure flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm", className)}
      data-slot="tile-price"
    >
      {range && (
        <span className="font-sans text-[12px] text-muted-foreground">
          {t("product.priceFrom")}
        </span>
      )}
      <data value={price.minimum} className="leading-[18px] font-medium text-foreground">
        {money ? (
          formatMoney(price.minimum, money)
        ) : (
          <Placeholder chars={figureChars(price.minimum)} block />
        )}
      </data>
      {reduced && (
        <s className="text-xs leading-[14px] text-muted-foreground decoration-1">
          <span className="sr-only">{t("product.regularPrice")} </span>
          {money ? (
            formatMoney(price.regular, money)
          ) : (
            <Placeholder chars={figureChars(price.regular)} block />
          )}
        </s>
      )}
      {percent > 0 && (
        <span className={badgeVariants()}>
          {t("product.discount", {
            percent: money ? formatNumber(percent, money.locale) : percent,
          })}
        </span>
      )}
    </p>
  );
}
