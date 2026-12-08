// Class names the block views share, so blocks look alike on every page (spec 07; the canvas's
// Home and CMS page boards, DS-11).

/** A block's own heading: an `h2`, since the page owns its `h1` (spec 04, section 4.1). */
export const BLOCK_HEADING = "heading text-xl";

/**
 * A band's content box (D-108, D-133): when the block is full width on a full-width page (`band`, the
 * home page's bands by default), the page column inside the band, as the boards' `wf-page` (1440 px,
 * a 32 px gutter, 16 px below md); anywhere else, nothing more.
 */
export const BLOCK_COLUMN = "band:mx-auto band:w-full band:max-w-360 band:px-4 md:band:px-8";

/** Text in a block drawn edge to edge (`edge`): the page's gutter, so words never touch the window. */
export const BLOCK_EDGE_GUTTER = "edge:px-4 md:edge:px-8";

/**
 * Rich text from the editor (the CmsPage boards, DS-11): a column at most 760 px wide whose
 * headings, paragraphs and lists sit 10 px apart, headings in the heading face at 24 px.
 */
export const RICH_TEXT =
  "flex max-w-190 flex-col *:flex *:flex-col *:gap-2.5 [&_a]:underline [&_a]:underline-offset-3 [&_h2]:heading [&_h2]:text-xl [&_h3]:heading [&_h3]:text-base [&_li]:ms-5 [&_ol]:list-decimal [&_ul]:list-disc";

/**
 * A block whose own box has a reading measure (760 px): full width on a full-width page (`band`),
 * the block's box spans the window and the measure moves to its children, so the content stays at
 * the column's start (D-133).
 */
export const FULL_MEASURE = "band:max-w-none band:*:max-w-190";
