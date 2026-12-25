// The class names of a CMS page's and the home page's frame, shared by the live pages, the draft
// preview and the editor canvas (#329), so all three draw the same column. No imports: the canvas is
// browser code and must not pull in the server renderer.

/**
 * The page column (1440 px, a 32 px gutter, 16 px on phones), 24 px above, 64 px below, its parts
 * 32 px apart (the CmsPage boards, DS-11): the `<main>` of the editor's and the draft preview's own
 * states and of a CMS block's preview.
 */
export const CMS_PAGE_MAIN = "mx-auto flex w-full max-w-360 flex-col gap-8 px-4 pt-6 pb-16 md:px-8";

/**
 * A CMS page's `<main>`, the public route's, the draft preview's and the canvas's (spec 04, sections
 * 4.6 and 6; D-133): full width, so a block can span the window as on the home page; 24 px above,
 * 64 px below, its parts 32 px apart. What is not a block keeps to the page column (`PAGE_INSET`);
 * the article holding the blocks carries `data-bleed`, and each block's width says where it sits.
 */
export const CMS_PAGE_WIDE = "flex w-full flex-col gap-8 pt-6 pb-16";

/** The page column on a full-width page, by margins (a part keeps its own maximum width). */
export const PAGE_INSET = "page-inset";

/** A CMS page's blocks under its heading, 32 px apart (the CmsPage boards). */
export const PAGE_ARTICLE = "flex flex-col gap-8";

/** A CMS page's heading: 32 px on phones, 44 px from md, at most 760 px wide with its line. */
export const PAGE_HEADER = "flex max-w-190 flex-col gap-3";
export const PAGE_HEADING = "heading text-2xl wrap-label md:text-3xl";
export const PAGE_LINE = "text-base";

/** The page column on the full-width home page, for what is not a block (the boards' `wf-page`). */
export const HOME_COLUMN = "mx-auto flex w-full max-w-360 flex-col gap-8 px-4 py-8 md:px-8";
export const HOME_HEADING = "heading text-3xl";

/** The full-width home page's `<main>` (`data-bleed`, D-108, D-133): its blocks one under another. */
export const HOME_MAIN = "flex w-full flex-col";

/** A CMS block alone, in the draft preview and on the canvas: a neutral dashed frame in the page column. */
export const BLOCK_FRAME = "rounded-lg border border-dashed p-4";
