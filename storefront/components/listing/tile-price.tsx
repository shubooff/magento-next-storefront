import { cn } from "cn";

import { badgeVariants } from "@/components/ui/badge-variants";
import { Placeholder } from "@/components/ui/placeholder";
import type { TilePrice as TilePriceValue } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format/money";
import type { MoneyFormat } from "@/lib/format/money";
import { formatNumber } from "@/lib/format/number";
import type { Translate } from "@/lib/i18n/messages";

/** A placeholder's width when nobody says how the shop writes prices ("$129.00"). */
const FIGURE_CHARS = 7;

/**
 * Magento's percentage as the nearest whole number; 100 only for a product that is free: Magento
 * rounds to two decimals, so $0.01 instead of $250.00 is "100" too.
 */
function wholePercent({ minimum, percentOff }: TilePriceValue): number {
  return minimum > 0 ? Math.min(99, Math.round(percentOff ?? 0)) : Math.round(percentOff ?? 0);
}

/**
 * A tile's guest price, Magento's values as they are: "From" when variants or options differ in
 * price, and otherwise the regular price struck through when the price is reduced. A "From" price
 * strikes nothing through: for a configurable product Magento's `minimum_price.regular_price` is
 * the lowest regular price of any variant, not that of the variant selling at the lowest price.
 * After a struck price comes Magento's discount as a badge ("−40 %"), its decimals not shown.
 * Drawn as the design system's Price at its `md` size (`nl-price--md`): figures in the mono face on
 * an 18 px line, the "From" in the sans face, 8 px apart. Without `money` (the store config not
 * read yet) the figures are placeholders and the rest is drawn from Magento's values (D-113), each
 * as wide as its price in the `expected` format: a wider bar would send the badge to a second line
 * on a phone, which the price then takes back.
 */
export function TilePrice({
  price,
  money,
  expected,
  t,
  className,
}: {
  price: TilePriceValue;
  money: MoneyFormat | null;
  /** While `money` is null: the format the page expects, from the locale and currency it knows. */
  expected?: MoneyFormat;
  t: Translate;
  className?: string;
}) {
  const range = price.maximum > price.minimum;
  const reduced = !range && price.regular > price.minimum;
  const percent = reduced ? wholePercent(price) : 0;
  const format = money ?? expected;
  const figure = (amount: number) =>
    money ? (
      formatMoney(amount, money)
    ) : (
      <Placeholder chars={expected ? formatMoney(amount, expected).length : FIGURE_CHARS} block />
    );
  return (
    <p
      className={cn("figure flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm", className)}
      data-slot="tile-price"
    >
      {range && (
        <span className="font-sans text-[12px] leading-[14px] text-muted-foreground">
          {t("product.priceFrom")}
        </span>
      )}
      <data value={price.minimum} className="leading-[18px] font-medium text-foreground">
        {figure(price.minimum)}
      </data>
      {reduced && (
        <s className="text-xs leading-[14px] text-muted-foreground decoration-1">
          <span className="sr-only">{t("product.regularPrice")} </span>
          {figure(price.regular)}
        </s>
      )}
      {percent > 0 && (
        <span className={badgeVariants()}>
          {t("product.discount", {
            percent: format ? formatNumber(percent, format.locale) : percent,
          })}
        </span>
      )}
    </p>
  );
}
