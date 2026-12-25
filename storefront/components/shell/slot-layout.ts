// The class names of the places the global slots are shown in (spec 04, section 2), shared by the shop
// and the editor, which draws a slot's block in its place (#354). No imports: the canvas is browser
// code. The mega menu's panel is in `components/header/menu-panel.ts`, as the menu is browser code too.

/** The announcement bar and its one centred line. */
export const ANNOUNCEMENT_BAR = "border-b bg-muted";
export const ANNOUNCEMENT_LINE =
  "mx-auto flex min-h-9 max-w-360 flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-2 text-center text-xs md:px-8";

/** The footer's inner frame and its columns: four, two on phones. */
export const FOOTER_FRAME = "mx-auto flex max-w-360 flex-col gap-8 px-4 pt-12 pb-8 md:px-8";
export const FOOTER_COLUMNS = "grid grid-cols-2 gap-x-6 gap-y-8 *:min-w-0 md:grid-cols-4";

/** The contact page's row, the form's column in it, and the details' box beside the form. */
export const CONTACT_ROW = "flex flex-wrap items-start gap-x-16 gap-y-8";
export const CONTACT_COLUMN = "flex max-w-160 min-w-0 flex-[1_1_480px] flex-col gap-4";
export const CONTACT_DETAILS = "flex min-w-0 flex-[0_1_320px] flex-col gap-3 border bg-card p-5";
export const CONTACT_DETAILS_TITLE = "m-0 text-base font-semibold";
