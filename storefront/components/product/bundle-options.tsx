"use client";

import type { ReactNode } from "react";

import { useChildSoldOut, useChoice } from "@/components/product/purchase-choice";
import {
  OptionExtra,
  optionPriceText,
  QuantityField,
  SoldOutMark,
} from "@/components/product/option-parts";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import { chooseBundle, setBundleQuantity } from "@/lib/catalog/product-choice";
import type { BundleChoice } from "@/lib/catalog/product-choice";
import type { BundleItem, BundleOptions, BundleSelection, OptionPrice } from "@/lib/catalog/types";
import type { MoneyFormat } from "@/lib/format/money";
import { formatNumber } from "@/lib/format/number";
import type { ClientTranslate } from "@/lib/i18n/translate";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

const NONE = "";

/**
 * A bundle's items (spec 03, section 4.1): one control per item as Magento defines it, a drop-down
 * or radio buttons for one choice, checkboxes for several (a multi-select too, which chooses the
 * same without modifier keys), with a quantity field where Magento lets the shopper set it. A
 * fixed-price bundle lists each selection's price as Magento gives it; `prices` is null until the
 * price entry is read, and the bundle's own price is the range above (nothing is added up here).
 */
export function BundleOptionsForm({
  options,
  prices,
  money,
}: {
  options: BundleOptions;
  prices: readonly OptionPrice[] | null;
  money: MoneyFormat | null;
}) {
  const t = useTranslator();
  const locale = useLocale();
  const [choice, setChoice] = useChoice<BundleChoice>();
  const soldOut = useChildSoldOut();
  const priceOf = (uid: string) => prices?.find((price) => price.uid === uid) ?? null;
  return (
    <div data-slot="product-options" data-kind="bundle" className="flex flex-col gap-5">
      {options.items.map((item) => (
        <BundleItemField
          key={item.uid}
          item={item}
          chosen={choice.selected[item.uid] ?? []}
          quantities={choice.quantities}
          onChoose={(uids) => setChoice((current) => chooseBundle(current, item.uid, uids))}
          onQuantity={(uid, text) => setChoice((current) => setBundleQuantity(current, uid, text))}
          priceOf={priceOf}
          money={money}
          soldOut={soldOut}
          locale={locale}
          t={t}
        />
      ))}
    </div>
  );
}

function BundleItemField({
  item,
  chosen,
  quantities,
  onChoose,
  onQuantity,
  priceOf,
  money,
  soldOut,
  locale,
  t,
}: {
  item: BundleItem;
  chosen: readonly string[];
  quantities: Readonly<Record<string, string>>;
  onChoose: (uids: readonly string[]) => void;
  onQuantity: (uid: string, text: string) => void;
  priceOf: (uid: string) => OptionPrice | null;
  money: MoneyFormat | null;
  soldOut: (sku: string) => boolean | null;
  locale: string;
  t: ClientTranslate;
}) {
  const chosenSet = new Set(chosen);
  const legend = (
    <legend className="mb-2 flex items-baseline gap-2 text-sm font-medium">
      {item.title}
      {item.required && (
        <span className="text-xs font-normal text-muted-foreground">
          {t("product.optionRequired")}
        </span>
      )}
    </legend>
  );
  const quantityFor = (selection: BundleSelection) =>
    selection.canChangeQuantity && chosenSet.has(selection.uid) ? (
      <QuantityField
        label={t("product.quantityOf", { name: selection.label })}
        value={quantities[selection.uid] ?? ""}
        min={1}
        onChange={(text) => onQuantity(selection.uid, text)}
      />
    ) : null;
  const text = (selection: BundleSelection) => (
    <>
      {!selection.canChangeQuantity && selection.quantity > 1 && (
        <span>
          {t("product.optionQuantity", { quantity: formatNumber(selection.quantity, locale) })}
        </span>
      )}
      <span>{selection.label}</span>
      <OptionExtra price={priceOf(selection.uid)} money={money} t={t} />
      <SoldOutMark soldOut={soldOut(selection.sku)} t={t} />
    </>
  );

  if (item.input === "select") {
    const current = item.selections.find((selection) => chosenSet.has(selection.uid));
    return (
      <fieldset
        data-slot="bundle-item"
        data-item={item.uid}
        data-input={item.input}
        className="flex flex-col gap-2"
      >
        {legend}
        {/* The native select (the design system's `nl-select-native`): its options are text, and the
            phone's own picker suits them better than a list drawn on the page. */}
        <NativeSelect
          aria-label={item.title}
          value={current?.uid ?? NONE}
          onChange={(event) => onChoose(event.target.value ? [event.target.value] : [])}
          className="max-w-md"
        >
          {(!current || !item.required) && (
            <NativeSelectOption value={NONE}>
              {item.required ? t("product.optionSelect") : t("product.optionNone")}
            </NativeSelectOption>
          )}
          {item.selections.map((selection) => (
            <NativeSelectOption key={selection.uid} value={selection.uid}>
              {selectionText(
                selection,
                priceOf(selection.uid),
                money,
                soldOut(selection.sku),
                locale,
                t,
              )}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {current && quantityFor(current)}
      </fieldset>
    );
  }

  const row = (selection: BundleSelection, control: ReactNode) => (
    <div key={selection.uid} className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <ChoiceRow value={selection.uid} soldOut={soldOut(selection.sku)} control={control}>
        {text(selection)}
      </ChoiceRow>
      {quantityFor(selection)}
    </div>
  );
  const fieldset = (children: ReactNode) => (
    <fieldset
      data-slot="bundle-item"
      data-item={item.uid}
      data-input={item.input}
      className="flex flex-col gap-2"
    >
      {legend}
      {children}
    </fieldset>
  );

  if (item.input === "radio") {
    return fieldset(
      <RadioGroup className="gap-2">
        {!item.required && (
          <ChoiceRow
            control={
              <RadioGroupItem
                name={item.uid}
                value={NONE}
                checked={chosen.length === 0}
                onChange={() => onChoose([])}
              />
            }
          >
            <span>{t("product.optionNone")}</span>
          </ChoiceRow>
        )}
        {item.selections.map((selection) =>
          row(
            selection,
            <RadioGroupItem
              name={item.uid}
              value={selection.uid}
              checked={chosenSet.has(selection.uid)}
              onChange={() => onChoose([selection.uid])}
            />,
          ),
        )}
      </RadioGroup>,
    );
  }

  return fieldset(
    <div className="flex flex-col gap-2">
      {item.selections.map((selection) =>
        row(
          selection,
          <Checkbox
            name={item.uid}
            value={selection.uid}
            checked={chosenSet.has(selection.uid)}
            onChange={(event) =>
              onChoose(
                event.target.checked
                  ? [...chosen, selection.uid]
                  : chosen.filter((uid) => uid !== selection.uid),
              )
            }
          />,
        ),
      )}
    </div>,
  );
}

/** A checkbox or radio and its text, in one `choice` label (the design system's `nl-check`). */
function ChoiceRow({
  value,
  soldOut,
  control,
  children,
}: {
  value?: string;
  soldOut?: boolean | null;
  control: ReactNode;
  children: ReactNode;
}) {
  return (
    <Label
      variant="choice"
      data-slot="option-value"
      data-value={value}
      data-state={soldOut ? "sold-out" : "available"}
      className={cn(soldOut && "text-muted-foreground")}
    >
      {control}
      {children}
    </Label>
  );
}

function selectionText(
  selection: BundleSelection,
  price: OptionPrice | null,
  money: MoneyFormat | null,
  soldOut: boolean | null,
  locale: string,
  t: ClientTranslate,
): string {
  const parts = [
    !selection.canChangeQuantity && selection.quantity > 1
      ? `${t("product.optionQuantity", { quantity: formatNumber(selection.quantity, locale) })} ${selection.label}`
      : selection.label,
  ];
  const extra = optionPriceText(price, money, t);
  if (extra) parts.push(extra);
  if (soldOut) parts.push(t("product.soldOut"));
  return parts.join(", ");
}
