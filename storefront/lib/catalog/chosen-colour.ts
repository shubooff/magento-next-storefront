import { isPlaceholder } from "@/lib/catalog/product";
import type { ChosenSwatch, Facet, ListingParams, ProductListing } from "@/lib/catalog/types";

// A listing filtered by one colour shows its products in that colour (#786, D-255; spec 03, 3.1).

/**
 * The colours a listing is filtered by (#786, D-255): of each facet with colour or image swatches, in
 * the unrefined listing's order, its value when exactly one is chosen. Two chosen values are none: a
 * card cannot show both. Several facets can have swatches (a colour, a finish), and which of them a
 * product comes in is its variants' to say (`inChosenColour`). No attribute is named here (D-036).
 */
export function chosenSwatches(
  params: ListingParams,
  facets: readonly Facet[],
): readonly ChosenSwatch[] {
  return facets.flatMap(({ code, options }) => {
    const [value, ...more] = params.filters[code] ?? [];
    const single = value !== undefined && more.length === 0;
    return single && options.some((option) => option.swatch) ? [{ code, value }] : [];
  });
}

/** An item of a listing that was asked for with its variants (the `…InColour` documents). */
type VariantItem = {
  readonly uid: string;
  readonly variants?: ReadonlyArray<{
    readonly attributes: ReadonlyArray<{
      readonly code: string | null;
      readonly value_index: number | null;
    } | null> | null;
    readonly product: { readonly small_image: { readonly url: string | null } | null } | null;
  } | null> | null;
};

type Variant = NonNullable<NonNullable<VariantItem["variants"]>[number]>;

function comesIn(variant: Variant, { code, value }: ChosenSwatch): boolean {
  return Boolean(
    variant.attributes?.some(
      (attribute) => attribute?.code === code && String(attribute.value_index) === value,
    ),
  );
}

/**
 * The listing with each configurable product shown in the chosen colour, the first of `chosen` that
 * its variants come in: the picture of the first variant of that colour that has one, else the
 * product's own. A product without such a variant (a simple one with the attribute) stays as it is.
 */
export function inChosenColour(
  listing: ProductListing,
  items: ReadonlyArray<VariantItem | null> | null | undefined,
  chosen: readonly ChosenSwatch[],
): ProductListing {
  const variantsOf = new Map(
    (items ?? []).flatMap((item) =>
      item
        ? [[item.uid, (item.variants ?? []).filter((variant) => variant !== null)] as const]
        : [],
    ),
  );
  return {
    ...listing,
    products: listing.products.map((tile) => {
      const variants = variantsOf.get(tile.uid) ?? [];
      const colour = chosen.find((entry) => variants.some((variant) => comesIn(variant, entry)));
      if (!colour) return tile;
      const url = variants
        .filter((variant) => comesIn(variant, colour))
        .map((variant) => variant.product?.small_image?.url)
        .find((image) => image && !isPlaceholder(image));
      // Named as the product: a variant's own label is its internal name ("…-Black-XS").
      return { ...tile, chosen: colour, image: url ? { url, label: tile.name } : tile.image };
    }),
  };
}
