// A heading's anchor (D-108): the id a block's heading or a heading in rich text carries, so a link
// such as "#delivery" lands on it (the CmsPage boards' "On this page" links). It is made from the
// heading's text, so an editor can write the link without seeing the HTML: lower-case letters and
// digits of any script, words joined by hyphens, apostrophes dropped ("Size guide: women's
// clothing" → "size-guide-womens-clothing"). No React, no server-only: blocks, the editor and the
// sanitiser use it.

/** An anchor as the sanitiser lets it through: only this shape, at most 80 characters. */
export const ANCHOR = /^[\p{Ll}\p{Lo}\p{Lm}\p{N}]+(?:-[\p{Ll}\p{Lo}\p{Lm}\p{N}]+)*$/u;

const MAX_ANCHOR = 80;

/**
 * The anchor of a heading's text; empty when it has no letter or digit. Anything but a string (a
 * block on the editor's canvas whose props are not yet valid) has none.
 */
export function headingAnchor(text: unknown): string {
  if (typeof text !== "string") return "";
  const slug = text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLocaleLowerCase("en-US")
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  const cut = slug.slice(0, MAX_ANCHOR).replace(/-+$/, "");
  return ANCHOR.test(cut) ? cut : "";
}

/** The `id` prop for a heading: its anchor, or nothing. */
export function anchorId(text: unknown): string | undefined {
  return headingAnchor(text) || undefined;
}

/**
 * The ids of this shape that the shop's own pages use (`tests/unit/block-anchors.test.ts` holds the
 * list equal to the code), and "top", which every browser takes for the top of the page. Every other
 * id of ours, and every library's, has an underscore, which an anchor cannot hold.
 */
export const RESERVED_ANCHORS: ReadonlySet<string> = new Set([
  "account-addresses",
  "account-orders",
  "account-profile",
  "cart-new-in",
  "cart-summary-title",
  "checkout-email-placeholder",
  "checkout-summary-title",
  "listing-filters",
  "password",
  "profile-details",
  "profile-password",
  "rail-related",
  "rail-upsell",
  "search-browse",
  "top",
]);

/** An anchor an editor may give a block (#332, D-242): the anchor shape, and not one of the shop's. */
export function isBlockAnchor(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_ANCHOR &&
    ANCHOR.test(value) &&
    !RESERVED_ANCHORS.has(value)
  );
}

/** The blocks that draw a heading with its anchor (`anchorId`), and the prop that holds its text. */
export const HEADING_PROPS: Readonly<Record<string, string>> = {
  Hero: "title",
  MediaText: "heading",
  ProductCarousel: "heading",
  ProductGrid: "heading",
  CategoryTiles: "heading",
  SpecTable: "heading",
  Banner: "heading",
  Faq: "heading",
  BrandStrip: "heading",
};

/** The anchor of the heading a block draws from its props; empty for a block that draws none. */
export function propHeadingAnchor(type: string, props: Readonly<Record<string, unknown>>): string {
  return Object.hasOwn(HEADING_PROPS, type) ? headingAnchor(props[HEADING_PROPS[type]!]) : "";
}
