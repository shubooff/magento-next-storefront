import { Placeholder } from "@/components/ui/placeholder";
import type { ProductPrices } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format/money";
import type { MoneyFormat } from "@/lib/format/money";
import { formatNumber } from "@/lib/format/number";
import type { ClientTranslate } from "@/lib/i18n/translate";

/**
 * How a price with a range is written: `from` ("From $10.00"; a grouped product always, since
 * its children's prices are listed beside them), `range` ("$10.00 – $20.00", a bundle's or
 * downloadable product's range as Magento returns it, spec 03 section 4.1), or `auto` (`from`
 * when the maximum is above the minimum).
 */
export type PriceDisplay = "auto" | "from" | "range";

const FINAL = "text-lg leading-6 font-medium text-foreground";

/** The widest a formatted price usually is ("$1,234.00"), for its placeholder. */
const PRICE_CHARS = 9;
/** A range ("$1,234.00 – $2,345.00"): two figures and the dash between them. */
const RANGE_CHARS = PRICE_CHARS * 2 + 3;

/**
 * A guest price, Magento's values as they are: the range by `display`, otherwise the regular
 * price struck through when it is reduced, and tier prices below. Used on the server and, for a
 * chosen variant, in the browser. Without `prices` it is the price's hole while it is read (D-113):
 * the same lines, the figure a placeholder, a grouped product's "From" already known, a bundle's or
 * downloadable product's range as wide as two figures (it can wrap where the range would).
 */
export function ProductPriceView(
  props:
    | {
        prices: Pick<ProductPrices, "minimum" | "maximum" | "regular" | "tiers">;
        money: MoneyFormat;
        t: ClientTranslate;
        display?: PriceDisplay;
      }
    | { prices: null; t: ClientTranslate; display?: PriceDisplay },
) {
  const { t, display = "auto" } = props;
  if (props.prices === null) {
    return (
      <div aria-busy="true" data-slot="product-price" className="flex flex-col gap-2">
        <p className="figure flex flex-wrap items-baseline gap-x-2 gap-y-1">
          {display === "from" && (
            <span className="font-sans text-[12px] leading-[14px] text-muted-foreground">
              {t("product.priceFrom")}
            </span>
          )}
          <span className={FINAL}>
            <Placeholder chars={display === "range" ? RANGE_CHARS : PRICE_CHARS} />
          </span>
        </p>
      </div>
    );
  }
  const { prices, money } = props;
  const spread = prices.maximum > prices.minimum;
  const range = display === "from" || (display === "auto" && spread);
  const reduced = !range && !spread && prices.regular > prices.minimum;
  return (
    <div data-slot="product-price" className="flex flex-col gap-2">
      {/* The design system's Price at size lg (`nl-price--lg`): figures, the final price 20 px. */}
      <p className="figure flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {display === "range" && spread ? (
          <span className={FINAL}>
            {t("product.priceRange", {
              from: formatMoney(prices.minimum, money),
              to: formatMoney(prices.maximum, money),
            })}
          </span>
        ) : (
          <>
            {range && (
              <span className="font-sans text-[12px] leading-[14px] text-muted-foreground">
                {t("product.priceFrom")}
              </span>
            )}
            <data value={prices.minimum} className={FINAL}>
              {formatMoney(prices.minimum, money)}
            </data>
            {reduced && (
              <s className="text-sm leading-[18px] text-muted-foreground decoration-1">
                <span className="sr-only">{t("product.regularPrice")} </span>
                {formatMoney(prices.regular, money)}
              </s>
            )}
          </>
        )}
      </p>
      {prices.tiers.length > 0 && (
        <ul data-slot="tier-prices" className="flex flex-col gap-0.5 text-sm">
          {prices.tiers.map((tier) => (
            <li key={tier.quantity}>
              {t("product.tierPrice", {
                quantity: formatNumber(tier.quantity, money.locale),
                price: formatMoney(tier.price, money),
              })}
              {tier.percentOff != null && tier.percentOff > 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  {t("product.tierSaving", {
                    percent: formatNumber(tier.percentOff, money.locale),
                  })}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
