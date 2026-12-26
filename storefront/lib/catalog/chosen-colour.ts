import { isPlaceholder } from "@/lib/catalog/product";
import type { ChosenSwatch, Facet, ListingParams, ProductListing } from "@/lib/catalog/types";

// A listing filtered by one colour shows its products in that colour (#786, D-255; spec 03, 3.1).

/**
 * The one colour a listing is filtered by (#786, D-255): the first facet, in the unrefined listing's
 * order, that has colour or image swatches and exactly one chosen value. Null with none, and with two
 * or more colours chosen, when a card cannot show them all. No attribute is named here (D-036).
 */
export function chosenSwatch(params: ListingParams, facets: readonly Facet[]): ChosenSwatch | null {
  for (const facet of facets) {
    if (!facet.options.some((option) => option.swatch)) continue;
    const values = params.filters[facet.code] ?? [];
    if (values.length > 0) {
      return values.length === 1 ? { code: facet.code, value: values[0]! } : null;
    }
  }
  return null;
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

/**
 * The listing with each configurable product shown in the chosen colour: the picture of its first
 * variant of that colour that has one, else the product's own. A product without such a variant (a
 * simple one with the attribute) stays as it is.
 */
export function inChosenColour(
  listing: ProductListing,
  items: ReadonlyArray<VariantItem | null> | null | undefined,
  chosen: ChosenSwatch,
): ProductListing {
  const matching = new Map(
    (items ?? []).flatMap((item) => {
      const variants = (item?.variants ?? []).filter((variant) =>
        variant?.attributes?.some(
          (attribute) =>
            attribute?.code === chosen.code && String(attribute.value_index) === chosen.value,
        ),
      );
      return item && variants.length > 0 ? [[item.uid, variants] as const] : [];
    }),
  );
  return {
    ...listing,
    products: listing.products.map((tile) => {
      const variants = matching.get(tile.uid);
      if (!variants) return tile;
      const url = variants
        .map((variant) => variant?.product?.small_image?.url)
        .find((image) => image && !isPlaceholder(image));
      // Named as the product: a variant's own label is its internal name ("…-Black-XS").
      return { ...tile, chosen, image: url ? { url, label: tile.name } : tile.image };
    }),
  };
}
