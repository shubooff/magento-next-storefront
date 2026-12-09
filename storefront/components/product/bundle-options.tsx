"use client";

import { useId } from "react";
import type { ReactNode } from "react";

import { QuantityStepper } from "@/components/cart/quantity-stepper";
import { useChildSoldOut, useChoice } from "@/components/product/purchase-choice";
import { OptionExtra, optionPriceText, SoldOutMark } from "@/components/product/option-parts";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import {
  chooseBundle,
  MAX_QUANTITY,
  parseQuantity,
  setBundleQuantity,
} from "@/lib/catalog/product-choice";
import type { BundleChoice } from "@/lib/catalog/product-choice";
import type { BundleItem, BundleOptions, BundleSelection, OptionPrice } from "@/lib/catalog/types";
import type { MoneyFormat } from "@/lib/format/money";
import { formatNumber } from "@/lib/format/number";
import type { ClientTranslate } from "@/lib/i18n/translate";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

const NONE = "";

/**
 * A bundle's items (spec 03, section 4.1; the bundle board): one control per item as Magento
 * defines it, a drop-down, radio buttons, checkboxes or a multi-select, each named "Title ·
 * required" or "· optional", with a quantity stepper beside a chosen selection whose quantity the
 * shopper may set, and the note that the set's price is shown in the cart. A fixed-price bundle
 * lists each selection's price as Magento gives it; `prices` is null until the price entry is read,
 * and the bundle's own price is the range above (nothing is added up here, rule 17).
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
    <div data-slot="product-options" data-kind="bundle" className="flex flex-col gap-[18px]">
      {options.items.map((item) => (
        <BundleItemField
          key={item.uid}
          item={item}
          chosen={choice.selected[item.uid] ?? []}
          quantities={choice.quantities}
          onChoose={(uids) => setChoice((current) => chooseBundle(current, item.uid, uids))}
          onQuantity={(uid, quantity) =>
            setChoice((current) => setBundleQuantity(current, uid, String(quantity)))
          }
          priceOf={priceOf}
          money={money}
          soldOut={soldOut}
          locale={locale}
          t={t}
        />
      ))}
      <p className="text-xs leading-4 text-muted-foreground">{t("product.bundlePriceNote")}</p>
    </div>
  );
}

function itemLabel(item: BundleItem, t: ClientTranslate): string {
  const title = { title: item.title };
  if (item.input === "multi") {
    return item.required
      ? t("product.bundleItemAnyRequired", title)
      : t("product.bundleItemAnyOptional", title);
  }
  return item.required
    ? t("product.bundleItemRequired", title)
    : t("product.bundleItemOptional", title);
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
  onQuantity: (uid: string, quantity: number) => void;
  priceOf: (uid: string) => OptionPrice | null;
  money: MoneyFormat | null;
  soldOut: (sku: string) => boolean | null;
  locale: string;
  t: ClientTranslate;
}) {
  const id = useId();
  const chosenSet = new Set(chosen);
  const label = itemLabel(item, t);
  const quantityFor = (selection: BundleSelection) =>
    selection.canChangeQuantity && chosenSet.has(selection.uid) ? (
      <QuantityStepper
        value={parseQuantity(quantities[selection.uid] ?? "") ?? 1}
        min={1}
        max={MAX_QUANTITY}
        onChange={(quantity) => onQuantity(selection.uid, quantity)}
        label={t("product.quantityOf", { name: selection.label })}
        decreaseLabel={t("product.stepDown")}
        increaseLabel={t("product.stepUp")}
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
  const optionText = (selection: BundleSelection) =>
    selectionText(selection, priceOf(selection.uid), money, soldOut(selection.sku), locale, t);

  if (item.input === "select") {
    const current = item.selections.find((selection) => chosenSet.has(selection.uid));
    return (
      <Field
        data-slot="bundle-item"
        data-item={item.uid}
        data-input={item.input}
        className="max-w-[360px]"
      >
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {/* The native select (the design system's `nl-select-native`): its options are text, and the
            phone's own picker suits them better than a list drawn on the page. */}
        <NativeSelect
          id={id}
          value={current?.uid ?? NONE}
          onChange={(event) => onChoose(event.target.value ? [event.target.value] : [])}
        >
          {(!current || !item.required) && (
            <NativeSelectOption value={NONE}>
              {item.required ? t("product.optionSelect") : t("product.optionNone")}
            </NativeSelectOption>
          )}
          {item.selections.map((selection) => (
            <NativeSelectOption key={selection.uid} value={selection.uid}>
              {optionText(selection)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {current && quantityFor(current)}
      </Field>
    );
  }

  if (item.input === "multi") {
    // The board's multi-select (a native `<select multiple>`, 64 px): its quantity steppers, where
    // Magento lets the shopper set one, follow it.
    const steppers = item.selections.flatMap((selection) => {
      const stepper = quantityFor(selection);
      return stepper ? [<div key={selection.uid}>{stepper}</div>] : [];
    });
    return (
      <Field data-slot="bundle-item" data-item={item.uid} data-input={item.input}>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <NativeSelect
          id={id}
          multiple
          className="max-w-[360px]"
          value={[...chosen]}
          onChange={(event) =>
            onChoose(Array.from(event.target.selectedOptions, (option) => option.value))
          }
        >
          {item.selections.map((selection) => (
            <NativeSelectOption key={selection.uid} value={selection.uid}>
              {optionText(selection)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {steppers.length > 0 && <div className="flex flex-col gap-2.5">{steppers}</div>}
      </Field>
    );
  }

  // A choice fills its row; with a quantity stepper beside it, the two share one.
  const row = (selection: BundleSelection, control: ReactNode) => {
    const choice = (
      <ChoiceRow
        key={selection.uid}
        value={selection.uid}
        soldOut={soldOut(selection.sku)}
        control={control}
      >
        {text(selection)}
      </ChoiceRow>
    );
    const stepper = quantityFor(selection);
    return stepper ? (
      <div key={selection.uid} className="flex flex-wrap items-center gap-3">
        {choice}
        {stepper}
      </div>
    ) : (
      choice
    );
  };

  if (item.input === "radio") {
    return (
      <fieldset
        data-slot="bundle-item"
        data-item={item.uid}
        data-input={item.input}
        className="grid max-w-[360px] min-w-0 gap-2"
      >
        {/* The design system's RadioGroup is this fieldset (`nl-radio-group`): its legend names
            the radios, which share a name, so no second group goes inside it. */}
        <legend className="mb-1 text-sm leading-5 font-medium">{label}</legend>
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
      </fieldset>
    );
  }

  return (
    <fieldset
      data-slot="bundle-item"
      data-item={item.uid}
      data-input={item.input}
      className="flex flex-col gap-2.5"
    >
      <legend className="mb-2 text-sm leading-5 font-medium">{label}</legend>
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
    </fieldset>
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
