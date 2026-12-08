import { PRICE_CODE, priceRange } from "@/lib/catalog/listing-url";
import type { Facet } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format/money";
import type { MoneyFormat } from "@/lib/format/money";
import type { ClientTranslate } from "@/lib/i18n/translate";

/**
 * The label of a filter value as the URL writes it (Magento's option value; a price range as
 * `from-to`): the facet option's label, a price range formatted in the store's currency, or the
 * value itself when no facet lists it.
 */
export function filterLabel(
  code: string,
  value: string,
  facets: readonly Facet[],
  money: MoneyFormat,
  t: ClientTranslate,
): string {
  if (code === PRICE_CODE) {
    const range = priceRange(value);
    if (range?.from !== undefined && range.to !== undefined) {
      return t("listing.priceRange", {
        from: formatMoney(Number(range.from), money),
        to: formatMoney(Number(range.to), money),
      });
    }
    if (range?.from !== undefined) {
      return t("listing.priceFrom", { from: formatMoney(Number(range.from), money) });
    }
    if (range?.to !== undefined) {
      return t("listing.priceUpTo", { to: formatMoney(Number(range.to), money) });
    }
    return value;
  }
  const facet = facets.find((entry) => entry.code === code);
  return facet?.options.find((option) => option.value === value)?.label ?? value;
}
