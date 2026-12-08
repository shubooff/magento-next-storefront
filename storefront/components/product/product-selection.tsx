"use client";

import { useSearchParams } from "next/navigation";
import { createContext, use, useCallback, useLayoutEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import type {
  ConfigurableOptions,
  ProductOptions,
  ProductVariant,
  StockState,
} from "@/lib/catalog/types";
import {
  choose,
  parseSelection,
  selectedVariant,
  selectionSearch,
} from "@/lib/catalog/variant-selection";
import type { Selection } from "@/lib/catalog/variant-selection";

// The product page's selection state (spec 03, section 4). The URL is its only source: the
// selection is read with `useSearchParams` and written with `history.replaceState`, which Next.js
// passes to the router, so every part that shows it (picker, gallery, price, buy box) updates
// without a request, and a reload restores it. Each of those parts reads it inside its own
// Suspense boundary, whose fallback is the part with nothing chosen: what the static shell shows.
// Stock reaches the provider from the stock hole, which renders `PublishStock`.

type ContextValue = {
  readonly options: ProductOptions | null;
  /** The variants' stock by SKU; null until the stock hole has answered. */
  readonly stock: ReadonlyMap<string, StockState> | null;
  readonly setStock: (stock: ReadonlyMap<string, StockState>) => void;
};

const SelectionContext = createContext<ContextValue>({
  options: null,
  stock: null,
  setStock: () => {},
});

export function ProductSelectionProvider({
  options,
  children,
}: {
  options: ProductOptions | null;
  children: ReactNode;
}) {
  const [stock, setStock] = useState<ReadonlyMap<string, StockState> | null>(null);
  const value = useMemo(() => ({ options, stock, setStock }), [options, stock]);
  return <SelectionContext value={value}>{children}</SelectionContext>;
}

/** A configurable product's options and variant matrix; null for any other product. */
export function useConfigurableOptions(): ConfigurableOptions | null {
  const { options } = use(SelectionContext);
  return options?.kind === "configurable" ? options : null;
}

/**
 * The stock the stock hole handed over, by SKU: a configurable product's variants, or a grouped
 * product's children or a bundle's selections' products; null until stock is known.
 */
export function useVariantStock(): ReadonlyMap<string, StockState> | null {
  return use(SelectionContext).stock;
}

/**
 * The SKUs of sold-out variants; null until stock is known. A variant the stock entry does not
 * list counts as sold out, as anything Magento does not report in stock does (D-073).
 */
export function useSoldOut(): ReadonlySet<string> | null {
  const options = useConfigurableOptions();
  const stock = useVariantStock();
  return useMemo(() => {
    if (!stock) return null;
    const skus = options?.variants.map((variant) => variant.sku) ?? [...stock.keys()];
    return new Set(skus.filter((sku) => !stock.get(sku)?.inStock));
  }, [options, stock]);
}

/**
 * The current selection, from the URL. Reads the search params, so the caller renders inside a
 * Suspense boundary.
 */
export function useSelection(): Selection {
  const options = useConfigurableOptions();
  const params = useSearchParams();
  return useMemo(() => (options ? parseSelection(options, params) : {}), [options, params]);
}

/** The variant the selection names once every option is chosen; null before. */
export function useSelectedVariant(): ProductVariant | null {
  const options = useConfigurableOptions();
  const selection = useSelection();
  return options ? selectedVariant(options, selection) : null;
}

/**
 * Chooses a value (or clears an option with `id` null), writing the URL in place. It starts from
 * the URL as it is now, not as of the last render: the router applies `replaceState` in a
 * transition, so a second quick click would otherwise drop the first.
 */
export function useChoose(): (code: string, id: string | null) => void {
  const options = useConfigurableOptions();
  return useCallback(
    (code, id) => {
      if (!options) return;
      const { pathname, search, hash } = window.location;
      const current = parseSelection(options, new URLSearchParams(search));
      const next = choose(options, current, code, id);
      window.history.replaceState(
        null,
        "",
        pathname + selectionSearch(options, next, search) + hash,
      );
    },
    [options],
  );
}

/**
 * Hands the stock hole's answer to the provider: each variant's stock. Rendered by the stock
 * hole, so the picker's sold-out labels follow the same entry as the buy button.
 */
export function PublishStock({
  variants,
}: {
  variants: readonly (StockState & { readonly sku: string })[];
}) {
  const { setStock } = use(SelectionContext);
  const key = JSON.stringify(
    variants.map(({ sku, inStock, onlyLeft }) => [sku, inStock, onlyLeft]),
  );
  // Before paint, keyed on the key, not the array: a hole rendered again with the same stock
  // changes nothing (spec 00 section 3.1).
  useLayoutEffect(() => {
    const entries = JSON.parse(key) as [string, boolean, number | null][];
    setStock(new Map(entries.map(([sku, inStock, onlyLeft]) => [sku, { inStock, onlyLeft }])));
  }, [key, setStock]);
  return null;
}
