import { z } from "zod";
import { headingLevelShape } from "@/blocks/shared/options";

/**
 * The shop's brands in an endless strip (spec 04, section 4.4; #227, D-087): the options of the
 * product attribute `brand`, read at render, never stored. Only the heading is the editor's.
 */
export const brandStripSchema = z.strictObject({
  id: z.string().min(1),
  heading: z.string().max(80),
  ...headingLevelShape,
});

export type BrandStripProps = z.infer<typeof brandStripSchema>;

/** At most this many brands show, so a shop with hundreds keeps a bounded strip. */
export const BRAND_STRIP_MAX = 48;

/**
 * One copy of the strip holds at least this many entries (brands repeated in order), so a copy is
 * wider than a wide screen and the loop never shows a gap.
 */
export const BRAND_STRIP_MIN_ENTRIES = 12;
