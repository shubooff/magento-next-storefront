"use client";

import { Image } from "@/components/ui/image";
import { Suspense } from "react";

import {
  useChoose,
  useConfigurableOptions,
  useSelection,
  useSoldOut,
  useVariantStock,
} from "@/components/product/product-selection";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import type {
  ConfigurableOption,
  ConfigurableOptions,
  OptionSwatch,
  StockState,
} from "@/lib/catalog/types";
import { valueOnlyLeft, valueState } from "@/lib/catalog/variant-selection";
import type { Selection, ValueState } from "@/lib/catalog/variant-selection";
import { formatNumber } from "@/lib/format/number";
import type { ClientTranslate } from "@/lib/i18n/translate";
import { toggleVariants } from "@/components/ui/toggle-variants";

const NO_SELECTION: Selection = {};

/**
 * A configurable product's options (spec 03, section 4), as the Product boards draw them: one
 * fieldset per option, its legend naming what is chosen, each value a toggle button (pressed when
 * chosen) whose name says its state: available, sold out but selectable, or not available with
 * what is chosen, which is disabled. An option with colour or image swatches is a row of buttons
 * with a 26 px swatch; the others a grid of five, each value with "Only N left" or "Sold out"
 * under it once stock is known (#243). It reads the selection from the URL, so it sits in its own
 * Suspense boundary; the fallback, in the static shell, is the same picker with nothing chosen.
 */
export function OptionPicker() {
  const options = useConfigurableOptions();
  if (!options) return null;
  return (
    <Suspense
      fallback={
        <OptionPickerView options={options} selection={NO_SELECTION} soldOut={null} stock={null} />
      }
    >
      <LiveOptionPicker options={options} />
    </Suspense>
  );
}

function LiveOptionPicker({ options }: { options: ConfigurableOptions }) {
  const selection = useSelection();
  const soldOut = useSoldOut();
  const stock = useVariantStock();
  const onChoose = useChoose();
  return (
    <OptionPickerView
      options={options}
      selection={selection}
      soldOut={soldOut}
      stock={stock}
      onChoose={onChoose}
    />
  );
}

export function OptionPickerView({
  options,
  selection,
  soldOut,
  stock,
  onChoose,
}: {
  options: ConfigurableOptions;
  selection: Selection;
  soldOut: ReadonlySet<string> | null;
  stock: ReadonlyMap<string, StockState> | null;
  onChoose?: (code: string, id: string) => void;
}) {
  const t = useTranslator();
  const locale = useLocale();
  // `contents`: the fieldsets are the buy column's own parts, 20 px apart, as the boards draw them.
  return (
    <div data-slot="product-options" className="contents">
      {options.options.map((option) => (
        <OptionGroup
          key={option.code}
          product={options}
          option={option}
          selection={selection}
          soldOut={soldOut}
          stock={stock}
          onChoose={onChoose}
          locale={locale}
          t={t}
        />
      ))}
    </div>
  );
}

function OptionGroup({
  product,
  option,
  selection,
  soldOut,
  stock,
  onChoose,
  locale,
  t,
}: {
  product: ConfigurableOptions;
  option: ConfigurableOption;
  selection: Selection;
  soldOut: ReadonlySet<string> | null;
  stock: ReadonlyMap<string, StockState> | null;
  onChoose?: (code: string, id: string) => void;
  locale: string;
  t: ClientTranslate;
}) {
  const chosenId = selection[option.code];
  const chosen = option.values.find((value) => value.id === chosenId);
  const chosenState = chosen
    ? valueState(product, selection, option.code, chosen.id, soldOut)
    : null;
  const swatched = option.values.some((value) => value.swatch !== null);
  return (
    <fieldset
      data-slot="product-option"
      data-option={option.code}
      className="flex min-w-0 flex-col gap-2.5"
    >
      <legend className="mb-2.5 font-medium">
        {t("product.optionLegend", { option: option.label })}{" "}
        <span className="font-normal">
          {chosen
            ? chosenState === "sold-out"
              ? t("product.optionChosenSoldOut", { value: chosen.label })
              : chosen.label
            : t("product.optionChooseValue")}
        </span>
      </legend>
      <div className={swatched ? "flex flex-wrap gap-2" : "grid grid-cols-5 gap-2"}>
        {option.values.map((value) => {
          const state = valueState(product, selection, option.code, value.id, soldOut);
          const pressed = value.id === chosenId;
          const name = valueName(option.label, value.label, state, pressed, t);
          const choose = () => onChoose?.(option.code, value.id);
          if (swatched) {
            // A sold-out colour says so in words beside its label (spec 03 section 4: never colour
            // alone), and is named by what it shows ("Colour Blush Sold out"; axe's label-in-name).
            const soldOutNote = state === "sold-out";
            return (
              <button
                key={value.id}
                type="button"
                data-slot="option-value"
                data-value={value.id}
                data-state={state}
                aria-pressed={pressed}
                aria-label={soldOutNote ? undefined : name}
                disabled={state === "unavailable"}
                onClick={choose}
                className={toggleVariants({ variant: "swatch", size: null })}
              >
                {soldOutNote && <span className="sr-only">{option.label}</span>}
                <SwatchMark swatch={value.swatch} />
                {value.label}
                {soldOutNote && (
                  <span
                    data-slot="option-sold-out"
                    className="text-[11px] leading-[14px] text-muted-foreground"
                  >
                    {t("product.soldOut")}
                  </span>
                )}
              </button>
            );
          }
          const left =
            state === "available"
              ? valueOnlyLeft(product, selection, option.code, value.id, stock)
              : null;
          const note =
            state === "sold-out"
              ? t("product.soldOut")
              : left !== null
                ? t("product.onlyLeft", { count: formatNumber(left, locale) })
                : null;
          return (
            <button
              key={value.id}
              type="button"
              data-slot="option-value"
              data-value={value.id}
              data-state={state}
              aria-pressed={pressed}
              disabled={state === "unavailable"}
              onClick={choose}
              className={toggleVariants({ variant: "option", size: null })}
            >
              {/* Named by its content, so the name is what it shows ("Size S Only 2 left"; axe's
                  label-in-name); chosen is aria-pressed. The parts are blocks in the flex column,
                  so the browser puts a space between them; a comma would be read after one. */}
              <span className="sr-only">{option.label}</span>
              <span className="figure">{value.label}</span>
              {note && <span className="text-[11px] leading-[14px]">{note}</span>}
              {state === "unavailable" && (
                <span className="sr-only">{t("product.optionUnavailableShort")}</span>
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * "Size S, chosen", "Size XS, sold out": the board's names, the state in words. A chosen value says
 * only that it is chosen; the legend says when it is sold out ("Colour: Blush, sold out").
 */
function valueName(
  option: string,
  value: string,
  state: ValueState,
  pressed: boolean,
  t: ClientTranslate,
): string {
  if (state === "unavailable") return t("product.optionValueUnavailable", { option, value });
  if (pressed) return t("product.optionValueChosen", { option, value });
  if (state === "sold-out") return t("product.optionValueSoldOut", { option, value });
  return t("product.optionValue", { option, value });
}

function SwatchMark({ swatch }: { swatch: OptionSwatch }) {
  if (swatch?.kind === "color") {
    return (
      <span
        aria-hidden="true"
        className="size-[26px] shrink-0 rounded-[9999px] border border-swatch-ring"
        style={{ backgroundColor: swatch.color }}
      />
    );
  }
  if (swatch?.kind === "image") {
    return (
      <Image
        src={swatch.url}
        alt=""
        width={26}
        height={26}
        className="size-[26px] shrink-0 rounded-[9999px] border border-swatch-ring object-cover"
      />
    );
  }
  return <span aria-hidden="true" className="size-[26px] shrink-0" />;
}
