// The frame of the status pages' `main` (the 404 and error boards, spec 11; DS-5, DS-10): the
// board's 32 px page gutter (16 px on phones), 64 px above and below, and the 640 px column.
// Plain strings with no conflicting classes, so this module imports nothing: calling `cn` here put
// tailwind-merge into the error boundaries' chunk, a second copy on every route (+10.6 KB, DS-10).

export const STATUS_MAIN = "mx-auto flex w-full max-w-360 flex-col gap-8 px-4 py-16 md:px-8";
export const STATUS_SECTION = "flex max-w-160 flex-col items-start gap-4";

/** The status pages' heading (`h-page`: 32 px on phones, 44 px from `md`). */
export const STATUS_HEADING = "heading text-2xl wrap-label md:text-3xl";
