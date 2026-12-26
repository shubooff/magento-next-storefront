import { buttonVariants } from "@/components/ui/button-variants";
import { translator } from "@/lib/i18n/messages";
import type { Translate } from "@/lib/i18n/messages";

/**
 * What follows the header: the skip link's target. The underscore keeps it apart from the anchors of
 * CMS headings (`headingAnchor`, D-108), which never hold one: a heading "Content" is `content`.
 */
export const CONTENT_ID = "page_content";

/** Out of sight until it has the focus, then over the header. */
const HIDDEN_UNTIL_FOCUS = "not-focus:sr-only focus:fixed focus:top-2 focus:left-4 focus:z-50";

/**
 * "Skip to content" (#82): the page's first stop for the keyboard, past the announcement and the
 * menu. Hidden until it has the focus; then the design system's outline button over the header.
 */
export function SkipLink({ locale }: { locale: string }) {
  return (
    <a
      href={`#${CONTENT_ID}`}
      data-slot="skip-link"
      className={buttonVariants({ variant: "outline", className: HIDDEN_UNTIL_FOCUS })}
    >
      {translator(locale)("header.skip")}
    </a>
  );
}

/**
 * The target of a listing's "Skip to products": its own ID for each category and each search, since
 * the router keeps the listings visited before in the document, hidden, and a link jumps to the first
 * element with its ID. Written encoded, so any query makes a valid ID.
 */
export function productsId(listing: string): string {
  return `page_products_${encodeURIComponent(listing)}`;
}

/** "Skip to products" (#789, D-254): past the sort control and the filters, on a page with both. */
export function SkipToProducts({ target, t }: { target: string; t: Translate }) {
  return (
    <a
      href={`#${target}`}
      data-slot="skip-to-products"
      className={buttonVariants({ variant: "outline", className: HIDDEN_UNTIL_FOCUS })}
    >
      {t("category.skipToProducts")}
    </a>
  );
}
