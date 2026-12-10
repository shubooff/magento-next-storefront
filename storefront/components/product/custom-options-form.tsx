"use client";

import { CircleAlertIcon } from "lucide-react";

import { useCustomOptions } from "@/components/product/custom-options-context";
import { ChoiceRow, OptionExtra, optionPriceText } from "@/components/product/option-parts";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { characterLimit } from "@/lib/catalog/custom-options";
import type { CustomOptionProblem } from "@/lib/catalog/custom-options";
import type { CustomOption, OptionPrice } from "@/lib/catalog/types";
import type { MoneyFormat } from "@/lib/format/money";
import { formatNumber } from "@/lib/format/number";
import type { ClientTranslate } from "@/lib/i18n/translate";

const NONE = "";

/**
 * A product's custom options above its buy box (spec 03, section 4; D-150): a text field, a text
 * area, a date, a drop-down, radio buttons, checkboxes or a multi-select, each named "Title ·
 * required" or "· optional" with the price Magento lists for it, as the bundle board draws a
 * bundle's items. What is missing shows on the field once Add to cart was pressed (D-121's field
 * parts: `aria-invalid`, the error under it). `prices` is null until the price entry is read.
 */
export function CustomOptionsForm({
  prices,
  money,
}: {
  prices: readonly OptionPrice[] | null;
  money: MoneyFormat | null;
}) {
  const t = useTranslator();
  const locale = useLocale();
  const custom = useCustomOptions();
  if (!custom || custom.options.length === 0) return null;
  const priceOf = (uid: string) => prices?.find((price) => price.uid === uid) ?? null;
  return (
    <div data-slot="custom-options" className="flex flex-col gap-[18px]">
      {custom.options.map((option) => (
        <CustomOptionField
          key={option.uid}
          option={option}
          id={custom.fieldId(option.uid)}
          value={custom.values[option.uid]}
          onChange={(value) => custom.setValue(option.uid, value)}
          problem={custom.problems.get(option.uid) ?? null}
          priceOf={priceOf}
          money={money}
          locale={locale}
          t={t}
        />
      ))}
    </div>
  );
}

function optionLabel(option: CustomOption, t: ClientTranslate): string {
  const title = { title: option.title };
  if (option.input === "checkbox" || option.input === "multi") {
    return option.required
      ? t("product.itemAnyRequired", title)
      : t("product.itemAnyOptional", title);
  }
  return option.required ? t("product.itemRequired", title) : t("product.itemOptional", title);
}

function problemText(
  option: CustomOption,
  problem: CustomOptionProblem,
  locale: string,
  t: ClientTranslate,
): string {
  switch (problem) {
    case "required":
      return option.values.length > 0
        ? t("product.optionPick", { title: option.title })
        : t("product.optionEnter", { title: option.title });
    case "too-long":
      return t("product.optionTooLong", { max: formatNumber(characterLimit(option), locale) });
    case "date":
      return t("product.optionDate");
  }
}

function CustomOptionField({
  option,
  id,
  value,
  onChange,
  problem,
  priceOf,
  money,
  locale,
  t,
}: {
  option: CustomOption;
  id: string;
  value: string | readonly string[] | undefined;
  onChange: (value: string | readonly string[]) => void;
  problem: CustomOptionProblem | null;
  priceOf: (uid: string) => OptionPrice | null;
  money: MoneyFormat | null;
  locale: string;
  t: ClientTranslate;
}) {
  const errorId = `${id}-error`;
  const descriptionId = `${id}-description`;
  const invalid = problem !== null;
  const error = problem ? (
    <FieldError id={errorId}>
      <CircleAlertIcon aria-hidden="true" />
      {problemText(option, problem, locale, t)}
    </FieldError>
  ) : null;
  const chosen = new Set(typeof value === "string" ? (value ? [value] : []) : (value ?? []));
  const label = optionLabel(option, t);
  const common = {
    "data-slot": "custom-option",
    "data-option": option.uid,
    "data-input": option.input,
  } as const;

  if (option.values.length === 0) {
    // A typed option: its price is the option's own.
    const text = typeof value === "string" ? value : "";
    const limit = option.maxCharacters > 0 ? characterLimit(option) : null;
    const described = [limit !== null && descriptionId, invalid && errorId].filter(Boolean);
    const control = {
      id,
      value: text,
      required: option.required,
      "aria-invalid": invalid || undefined,
      "aria-describedby": described.length > 0 ? described.join(" ") : undefined,
    };
    return (
      <Field {...common} data-invalid={invalid || undefined} className="max-w-[360px]">
        <FieldLabel htmlFor={id}>
          {label}
          <OptionExtra price={priceOf(option.uid)} money={money} t={t} />
        </FieldLabel>
        {option.input === "area" ? (
          <Textarea
            {...control}
            rows={3}
            maxLength={limit ?? undefined}
            onChange={(event) => onChange(event.target.value)}
          />
        ) : option.input === "date" ? (
          <Input {...control} type="date" onChange={(event) => onChange(event.target.value)} />
        ) : (
          <Input
            {...control}
            type="text"
            maxLength={limit ?? undefined}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
        {limit !== null && (
          <FieldDescription id={descriptionId}>
            {t("product.optionCharacters", { max: formatNumber(limit, locale) })}
          </FieldDescription>
        )}
        {error}
      </Field>
    );
  }

  const valueText = (uid: string, title: string) => {
    const extra = optionPriceText(priceOf(uid), money, t);
    return extra ? `${title}, ${extra}` : title;
  };

  if (option.input === "select" || option.input === "multi") {
    const multiple = option.input === "multi";
    return (
      <Field {...common} data-invalid={invalid || undefined} className="max-w-[360px]">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {/* The native select, as the bundle board draws a bundle's drop-down and multi-select. */}
        <NativeSelect
          id={id}
          multiple={multiple}
          required={option.required}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          value={multiple ? [...chosen] : ([...chosen][0] ?? NONE)}
          onChange={(event) =>
            onChange(
              multiple
                ? Array.from(event.target.selectedOptions, (selected) => selected.value)
                : event.target.value,
            )
          }
        >
          {!multiple && (
            <NativeSelectOption value={NONE}>
              {option.required ? t("product.optionSelect") : t("product.optionNone")}
            </NativeSelectOption>
          )}
          {option.values.map((v) => (
            <NativeSelectOption key={v.uid} value={v.uid}>
              {valueText(v.uid, v.title)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {error}
      </Field>
    );
  }

  const radio = option.input === "radio";
  return (
    <fieldset
      {...common}
      data-invalid={invalid || undefined}
      aria-describedby={invalid ? errorId : undefined}
      className={radio ? "grid max-w-[360px] min-w-0 gap-2" : "flex flex-col gap-2.5"}
    >
      <legend className="mb-1 text-sm leading-5 font-medium">{label}</legend>
      {radio && !option.required && (
        <ChoiceRow
          control={
            <RadioGroupItem
              name={option.uid}
              value={NONE}
              checked={chosen.size === 0}
              onChange={() => onChange(NONE)}
            />
          }
        >
          <span>{t("product.optionNone")}</span>
        </ChoiceRow>
      )}
      {option.values.map((v, index) => {
        // The first control carries the option's id, so a refused option can be focused.
        const controlId = index === 0 && (!radio || option.required) ? id : undefined;
        return (
          <ChoiceRow
            key={v.uid}
            value={v.uid}
            control={
              radio ? (
                <RadioGroupItem
                  id={controlId}
                  name={option.uid}
                  value={v.uid}
                  checked={chosen.has(v.uid)}
                  aria-invalid={invalid || undefined}
                  onChange={() => onChange(v.uid)}
                />
              ) : (
                <Checkbox
                  id={controlId}
                  name={option.uid}
                  value={v.uid}
                  checked={chosen.has(v.uid)}
                  aria-invalid={invalid || undefined}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...chosen, v.uid]
                        : [...chosen].filter((uid) => uid !== v.uid),
                    )
                  }
                />
              )
            }
          >
            <span>{v.title}</span>
            <OptionExtra price={priceOf(v.uid)} money={money} t={t} />
          </ChoiceRow>
        );
      })}
      {error}
    </fieldset>
  );
}
