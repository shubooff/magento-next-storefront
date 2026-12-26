import { formatNumber, pluralCategory } from "@/lib/format/number";
import type { ClientTranslate } from "@/lib/i18n/translate";

/**
 * "46 products": Magento's count of a listing, as the boards draw it in the toolbar (a 14 px figure
 * on an 18 px line). Rendered by the server where the page knows the count (a category's view,
 * #241), and by `ListingCount` from the listing store elsewhere. Not a live region: a view's count
 * mounts anew with each navigation, which screen readers do not announce; `ListingCountAnnouncer`
 * is the toolbar's one persistent live region.
 */
export function ListingTotal({
  count,
  locale,
  t,
}: {
  count: number;
  locale: string;
  t: ClientTranslate;
}) {
  return (
    <p className="figure-sm" data-slot="listing-count">
      {listingCountText(count, locale, t)}
    </p>
  );
}

/** "46 products", the number in the store's locale, the word in its messages' plural form. */
export function listingCountText(count: number, locale: string, t: ClientTranslate): string {
  const key =
    pluralCategory(count, t("catalogue.language")) === "one"
      ? "listing.countOne"
      : "listing.countOther";
  return t(key, { count: formatNumber(count, locale) });
}

/**
 * The count's place while it streams in: an empty figure of the count's line (`h-lh`, the 18 px
 * line of `figure-sm`) and as wide as "46 products" (11 characters of the monospace figure font),
 * so nothing in the toolbar moves when the count replaces it.
 */
export function ListingTotalPlaceholder() {
  return (
    <span
      aria-hidden="true"
      className="figure-sm inline-block h-lh w-[11ch]"
      data-slot="listing-count-placeholder"
    />
  );
}
