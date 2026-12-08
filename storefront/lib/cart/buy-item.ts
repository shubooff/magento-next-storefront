import type { ConfigurableOptions, ProductVariant } from "@/lib/catalog/types";

import type { AddedProduct, BuyItem } from "./types";

/**
 * A configurable product's buy item for the chosen variant (spec 05, section 4.4): the parent's
 * SKU with the chosen values' UIDs, and the line's options and image as the drawer shows them
 * before Magento answers. Null when a value of the variant is not among the options.
 */
export function variantItem(
  product: AddedProduct,
  options: ConfigurableOptions,
  variant: ProductVariant,
): BuyItem | null {
  const selected: string[] = [];
  const labels: { label: string; value: string }[] = [];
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
