import type {
  CatalogImage,
  ConfigurableOptions,
  ProductVariant,
  StockState,
} from "@/lib/catalog/types";

// A configurable product's selection (spec 03, section 4): option IDs by attribute code, read from
// and written to the URL (`?color=4&size=31`, Magento's option IDs as on listings, section 3.2).
// Pure, so the option picker, the gallery, the price and the buy box derive the same state, and
// unit tests cover it.

export type Selection = Readonly<Record<string, string>>;

/** A value's state given the other options chosen (spec 03, section 4), each shown with a text label. */
export type ValueState = "available" | "sold-out" | "unavailable";

type Params = { get(name: string): string | null };

function matches(variant: ProductVariant, selection: Selection, skip?: string): boolean {
  for (const [code, id] of Object.entries(selection)) {
    if (code !== skip && variant.options[code] !== id) return false;
  }
  return true;
}

/** The variants that agree with every chosen option, in Magento's order. */
export function matchingVariants(
  product: ConfigurableOptions,
  selection: Selection,
): ProductVariant[] {
  return product.variants.filter((variant) => matches(variant, selection));
}

/**
 * The variant a complete selection names: null while an option is still open, for a product
 * without options, and when the selection does not name exactly one variant.
 */
export function selectedVariant(
  product: ConfigurableOptions,
  selection: Selection,
): ProductVariant | null {
  if (product.options.length === 0) return null;
  if (!product.options.every((option) => option.code in selection)) return null;
  const matching = matchingVariants(product, selection);
  return matching.length === 1 ? (matching[0] ?? null) : null;
}

/**
 * Adds options to a selection in the product's option order, each only when a variant still has
 * it together with what is already kept, so the result always names at least one variant.
 */
function narrow(product: ConfigurableOptions, wanted: Selection, keep: Selection): Selection {
  const selection: Record<string, string> = { ...keep };
  for (const option of product.options) {
    if (option.code in selection) continue;
    const id = wanted[option.code];
    if (id === undefined || !option.values.some((value) => value.id === id)) continue;
    const next = { ...selection, [option.code]: id };
    if (product.variants.some((variant) => matches(variant, next))) selection[option.code] = id;
  }
  return selection;
}

/**
 * The selection a URL describes. A value the product does not have, or one that no variant has
 * together with the options before it, is dropped, so a stale or edited URL still shows a valid
 * state.
 */
export function parseSelection(product: ConfigurableOptions, params: Params): Selection {
  const wanted: Record<string, string> = {};
  for (const option of product.options) {
    const id = params.get(option.code);
    if (id !== null) wanted[option.code] = id;
  }
  return narrow(product, wanted, {});
}

/**
 * Chooses a value (or clears an option with `id` null). The other options stay chosen when a
 * variant has them together with the new value; those that no longer fit are cleared.
 */
export function choose(
  product: ConfigurableOptions,
  selection: Selection,
  code: string,
  id: string | null,
): Selection {
  const others = Object.fromEntries(Object.entries(selection).filter(([key]) => key !== code));
  if (id === null) return narrow(product, others, {});
  return narrow(product, others, { [code]: id });
}

/**
 * The search string for a selection: the URL's other parameters kept as they are, the options
 * after them in the product's option order, unchosen options removed. Starts with `?`, or is
 * empty.
 */
export function selectionSearch(
  product: ConfigurableOptions,
  selection: Selection,
  search: string,
): string {
  const params = new URLSearchParams(search);
  for (const option of product.options) params.delete(option.code);
  for (const option of product.options) {
    const id = selection[option.code];
    if (id !== undefined) params.set(option.code, id);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * A value's state. Unavailable (not selectable) when no variant has it with the options chosen
 * before its own, in the product's option order: so the first option is always selectable, and
 * choosing an earlier option clears the later ones that no longer fit, which keeps every variant
 * reachable. Sold out (still selectable) when every variant with it and the other options chosen
 * is sold out, or, if none has them all, every variant with it and the earlier ones. Otherwise
 * available. `soldOut` is null until stock is known, and then nothing is sold out.
 */
export function valueState(
  product: ConfigurableOptions,
  selection: Selection,
  code: string,
  id: string,
  soldOut: ReadonlySet<string> | null,
): ValueState {
  const index = product.options.findIndex((option) => option.code === code);
  const earlier: Record<string, string> = {};
  for (const option of product.options.slice(0, Math.max(index, 0))) {
    const chosen = selection[option.code];
    if (chosen !== undefined) earlier[option.code] = chosen;
  }
  const reachable = product.variants.filter(
    (variant) => variant.options[code] === id && matches(variant, earlier),
  );
  if (reachable.length === 0) return "unavailable";
  if (soldOut === null) return "available";
  const exact = reachable.filter((variant) => matches(variant, selection, code));
  const judged = exact.length > 0 ? exact : reachable;
  return judged.every((variant) => soldOut.has(variant.sku)) ? "sold-out" : "available";
}

/**
 * "Only N left" on a value (#243): the quantity Magento reports for the one variant that the
 * selection with this value names, while it is in stock and at or below the store's threshold;
 * null otherwise, and until stock is known.
 */
export function valueOnlyLeft(
  product: ConfigurableOptions,
  selection: Selection,
  code: string,
  id: string,
  stock: ReadonlyMap<string, StockState> | null,
): number | null {
  if (!stock) return null;
  const variant = selectedVariant(product, { ...selection, [code]: id });
  const entry = variant ? stock.get(variant.sku) : undefined;
  return entry?.inStock ? entry.onlyLeft : null;
}

/**
 * The options that choose the image: those shown with colour or image swatches, else the first.
 * Choosing only a size keeps the product's own image.
 */
function imageOptions(product: ConfigurableOptions): readonly string[] {
  const swatched = product.options.filter((option) =>
    option.values.some((value) => value.swatch !== null),
  );
  const chosen = swatched.length > 0 ? swatched : product.options.slice(0, 1);
  return chosen.map((option) => option.code);
}

/**
 * The image for a selection, once an option that chooses the image is chosen: the image of the
 * first variant that agrees with the whole selection, else with those options (the chosen
 * colour's); null before, or when no such variant has an image of its own.
 */
export function selectionImage(
  product: ConfigurableOptions,
  selection: Selection,
): CatalogImage | null {
  const relevant: Record<string, string> = {};
  for (const code of imageOptions(product)) {
    const id = selection[code];
    if (id !== undefined) relevant[code] = id;
  }
  if (Object.keys(relevant).length === 0) return null;
  const imageOf = (chosen: Selection) =>
    matchingVariants(product, chosen).find((variant) => variant.image)?.image;
  return imageOf(selection) ?? imageOf(relevant) ?? null;
}
