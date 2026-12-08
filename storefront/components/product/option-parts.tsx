import type { OptionPrice } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format/money";
import type { MoneyFormat } from "@/lib/format/money";
import { formatNumber } from "@/lib/format/number";
import type { ClientTranslate } from "@/lib/i18n/translate";

// Small parts the bundle, grouped and downloadable option forms share.

/** "+$2.00" or "+10% of the price", Magento's value as it is; null for none, zero or no format. */
export function optionPriceText(
  price: OptionPrice | null,
  money: MoneyFormat | null,
  t: ClientTranslate,
): string | null {
  if (!price || price.value <= 0 || !money) return null;
  if (price.kind === "percent") {
    return t("product.optionPercent", { percent: formatNumber(price.value, money.locale) });
  }
  return t("product.optionPrice", { price: formatMoney(price.value, money) });
}

/** An option's listed price beside its label. */
export function OptionExtra({
  price,
  money,
  t,
}: {
  price: OptionPrice | null;
  money: MoneyFormat | null;
  t: ClientTranslate;
}) {
  const text = optionPriceText(price, money, t);
  return text ? (
    <span data-slot="option-price" className="text-muted-foreground">
      {text}
    </span>
  ) : null;
}

/** "Sold out" in text beside a product that is, once stock is known. */
export function SoldOutMark({ soldOut, t }: { soldOut: boolean | null; t: ClientTranslate }) {
  return soldOut ? (
    <span data-slot="option-sold-out" className="text-xs font-medium text-muted-foreground">
      {t("product.soldOut")}
    </span>
  ) : null;
}
