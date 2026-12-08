"use client";

import { createContext, use, useMemo, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";

import { useVariantStock } from "@/components/product/product-selection";
import type { PurchaseStock } from "@/lib/catalog/product-choice";
import type { ProductStock, StockState } from "@/lib/catalog/types";

// What the shopper has chosen on a bundle, grouped or downloadable product (spec 03, section 4.1;
// D-079). Client state, not the URL: nothing else on the page follows it (their prices are not
// computed per choice) and a link to one choice has no use. The provider spans the option form and
// the buy box, which sit in different holes, so a hole resolving never resets what was chosen.

type ChoiceState = readonly [unknown, Dispatch<SetStateAction<unknown>>];

const ChoiceContext = createContext<ChoiceState | null>(null);

export function PurchaseChoiceProvider({
  initial,
  children,
}: {
  initial: unknown;
  children: ReactNode;
}) {
  const [choice, setChoice] = useState<unknown>(initial);
  const value = useMemo(() => [choice, setChoice] as const, [choice]);
  return <ChoiceContext value={value}>{children}</ChoiceContext>;
}

/** The choice and its setter; `T` is the shape the provider was given for this product's type. */
export function useChoice<T>(): readonly [T, Dispatch<SetStateAction<T>>] {
  const state = use(ChoiceContext);
  if (!state) throw new Error("useChoice is used outside PurchaseChoiceProvider");
  return state as unknown as readonly [T, Dispatch<SetStateAction<T>>];
}

/** The stock entry as the choice logic reads it: the product's own and its children's by SKU. */
export function purchaseStock(stock: ProductStock | null): PurchaseStock | null {
  if (!stock) return null;
  return {
    own: { inStock: stock.inStock, onlyLeft: stock.onlyLeft },
    bySku: new Map(stock.children.map((child) => [child.sku, child])),
  };
}

const SOLD_OUT: StockState = { inStock: false, onlyLeft: null };

/**
 * Whether a child product is sold out, from the stock the stock hole handed over: null until stock
 * is known. A product the entry does not list counts as sold out (D-073).
 */
export function useChildSoldOut(): (sku: string) => boolean | null {
  const stock = useVariantStock();
  return (sku) => (stock ? !(stock.get(sku) ?? SOLD_OUT).inStock : null);
}
