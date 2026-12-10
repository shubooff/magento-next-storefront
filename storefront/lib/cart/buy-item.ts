import { parseGroupedQuantity, parseQuantity } from "@/lib/catalog/product-choice";
import type { BundleChoice, DownloadableChoice, GroupedChoice } from "@/lib/catalog/product-choice";
import type {
  BundleOptions,
  ConfigurableOptions,
  DownloadableOptions,
  GroupedOptions,
  ProductVariant,
} from "@/lib/catalog/types";

import type { AddToCartInput } from "./input";
import type {
  AddedProduct,
  BuyInput,
  BuyItem,
  BuySelection,
  CartLineOption,
  CustomOptionsInput,
} from "./types";

// The buy box's choice as the add the action takes (spec 05, section 4.4), with the line's options
// and image as the drawer shows them before Magento answers (D-087). Pure, shared by the buy boxes
// and the cart's client state; the mapping to Magento's `CartItemInput` is `toCartItems`
// (`input.ts`), on the server.

/**
 * A configurable product's buy item for the chosen variant: the parent's SKU with the chosen
 * values' UIDs. Null when a value of the variant is not among the options.
 */
export function variantItem(
  product: AddedProduct,
  options: ConfigurableOptions,
  variant: ProductVariant,
): BuyItem | null {
  const selected: string[] = [];
  const labels: CartLineOption[] = [];
  for (const option of options.options) {
    const value = option.values.find((candidate) => candidate.id === variant.options[option.code]);
    if (!value) return null;
    selected.push(value.uid);
    labels.push({ label: option.label, value: value.label });
  }
  return {
    input: { kind: "configurable", sku: product.sku, selected },
    product: {
      ...product,
      variantSku: variant.sku,
      image: variant.image ?? product.image,
      options: labels,
    },
  };
}

/**
 * A bundle's buy item: every chosen selection, with the quantity the shopper typed where Magento
 * lets them set one. Null while a chosen selection's quantity is not a whole number of at least 1,
 * or nothing is chosen (the buy box is disabled then: `bundleState`).
 */
export function bundleItem(
  product: AddedProduct,
  options: BundleOptions,
  choice: BundleChoice,
): BuyItem | null {
  const selections: BuySelection[] = [];
  const labels: CartLineOption[] = [];
  for (const item of options.items) {
    const uids = new Set(choice.selected[item.uid] ?? []);
    const chosen = item.selections.filter((selection) => uids.has(selection.uid));
    for (const selection of chosen) {
      if (!selection.canChangeQuantity) {
        selections.push({ uid: selection.uid });
        continue;
      }
      const quantity = parseQuantity(choice.quantities[selection.uid] ?? "");
      if (quantity === null || quantity < 1) return null;
      selections.push({ uid: selection.uid, quantity });
    }
    if (chosen.length > 0) {
      labels.push({ label: item.title, value: chosen.map((s) => s.label).join(", ") });
    }
  }
  if (selections.length === 0) return null;
  return {
    input: { kind: "bundle", sku: product.sku, selections },
    product: { ...product, options: labels },
  };
}

/**
 * A grouped product's buy item: each child with a quantity above zero, sold-out children left out.
 * Null while a field is not a whole number, or no child is wanted (`groupedState`).
 */
export function groupedItem(
  product: AddedProduct,
  options: GroupedOptions,
  choice: GroupedChoice,
  isSoldOut: (sku: string) => boolean,
): BuyItem | null {
  const children: { sku: string; quantity: number }[] = [];
  const labels: CartLineOption[] = [];
  for (const child of options.children) {
    if (isSoldOut(child.sku)) continue;
    const quantity = parseGroupedQuantity(choice[child.sku] ?? "");
    if (quantity === null) return null;
    if (quantity === 0) continue;
    children.push({ sku: child.sku, quantity });
    labels.push({ label: child.name, value: String(quantity) });
  }
  if (children.length === 0) return null;
  return { input: { kind: "grouped", children }, product: { ...product, options: labels } };
}

/**
 * A downloadable product's buy item: the chosen links when they are bought separately (null while
 * none is), otherwise none, since every link comes with the product.
 */
export function downloadableItem(
  product: AddedProduct,
  options: DownloadableOptions,
  choice: DownloadableChoice,
): BuyItem | null {
  const chosen = new Set(choice);
  const links = options.separately ? options.links.filter((link) => chosen.has(link.uid)) : [];
  if (options.separately && links.length === 0) return null;
  return {
    input: { kind: "downloadable", sku: product.sku, links: links.map((link) => link.uid) },
    product: {
      ...product,
      options:
        links.length > 0
          ? [{ label: options.title, value: links.map((link) => link.title).join(", ") }]
          : [],
    },
  };
}

/** The action's input: the buy item with the stepper's quantity, where it has one. */
export function withQuantity(input: BuyInput, quantity: number): AddToCartInput {
  switch (input.kind) {
    case "simple":
      return { ...input, quantity };
    case "configurable":
      return { ...input, selected: [...input.selected], quantity };
    case "bundle":
      return { ...input, selections: input.selections.map((s) => ({ ...s })), quantity };
    case "downloadable":
      return { ...input, links: [...input.links], quantity };
    case "grouped":
      return { ...input, children: input.children.map((child) => ({ ...child })) };
  }
}

/**
 * The add with the product's custom options (D-150), and the line with their labels after the
 * type's own. A grouped product has none (Magento offers none for it).
 */
export function withCustomOptions(
  input: AddToCartInput,
  product: AddedProduct,
  custom: { readonly input: CustomOptionsInput; readonly labels: readonly CartLineOption[] },
): { input: AddToCartInput; product: AddedProduct } {
  if (input.kind === "grouped") return { input, product };
  const empty = custom.input.selected.length === 0 && custom.input.entered.length === 0;
  return {
    input: empty
      ? input
      : {
          ...input,
          custom: {
            selected: [...custom.input.selected],
            entered: custom.input.entered.map((option) => ({ ...option })),
          },
        },
    product: { ...product, options: [...product.options, ...custom.labels], customOptions: true },
  };
}

/** How many items the add puts in the cart: the badge's count while it is on its way. */
export function addedQuantity(input: AddToCartInput): number {
  return input.kind === "grouped"
    ? input.children.reduce((sum, child) => sum + child.quantity, 0)
    : input.quantity;
}

/**
 * Whether the add raises the line of the same product and choice, which the line names by its
 * SKU and variant: a simple or configurable product without custom options. A bundle's, grouped
 * child's or downloadable product's line does not name its choice, nor does a line's custom
 * options, so such an add shows as a new line until Magento answers. That holds for a product
 * with custom options even when none is filled in: the cart may hold a line of it that has some.
 */
export function raisesLine(
  input: { readonly kind: AddToCartInput["kind"]; readonly custom?: CustomOptionsInput },
  product: { readonly customOptions?: true },
): boolean {
  return (
    (input.kind === "simple" || input.kind === "configurable") &&
    !input.custom &&
    !product.customOptions
  );
}
