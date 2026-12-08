"use client";

import { numberFieldInputVariants } from "@/components/ui/number-field-variants";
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

/**
 * A whole-number quantity field, with the number field's `field` classes on a native input:
 * Base UI's NumberField would add about 8 KB to the product route, already near the 280 KB budget
 * (D-121). What is typed is kept as text and validated by the choice logic. 16 px below md, where
 * iOS zooms in on a smaller field (spec 07 section 6).
 */
export function QuantityField({
  label,
  value,
  min,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  min: number;
  disabled?: boolean;
  onChange: (text: string) => void;
}) {
  return (
    <input
      data-slot="quantity"
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={min}
      step={1}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={numberFieldInputVariants({ variant: "field" })}
    />
  );
}
