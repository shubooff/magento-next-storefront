/**
 * The category page's column as the Category boards draw it: 1440 px at most, a 32 px gutter (16 px on
 * phones), 20 px above and 64 px below, its parts 20 px apart. No imports: the editor canvas draws
 * the same column in the browser (#354).
 */
export const CATEGORY_MAIN = "mx-auto flex w-full max-w-360 flex-col gap-5 px-4 pt-5 pb-16 md:px-8";

/** The category's name: the page heading, 32 px on phones and 44 px from `md`. */
export const CATEGORY_HEADING = "heading text-2xl wrap-label md:text-3xl";
