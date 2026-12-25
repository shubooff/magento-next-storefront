/**
 * The product page's column as the Product boards draw it: 1440 px at most, a 32 px gutter (16 px on
 * phones), 20 px above and 64 px below, its parts 48 px apart. No imports: the editor canvas draws
 * the same column in the browser (#354).
 */
export const PRODUCT_MAIN = "mx-auto flex w-full max-w-360 flex-col gap-12 px-4 pt-5 pb-16 md:px-8";

/** The gallery and the buy column, side by side from `md`, and the buy column's parts. */
export const PRODUCT_COLUMNS = "grid items-start gap-x-12 gap-y-6 md:grid-cols-2";
export const PRODUCT_SUMMARY = "flex min-w-0 flex-col gap-5";

/** The product's name. */
export const PRODUCT_HEADING =
  "heading text-[32px] leading-[38px] wrap-anywhere md:text-[44px] md:leading-[48px]";
