import { z } from "zod";

import { categoryRefsSchema } from "@/blocks/fields/schema";
import { backgroundShape, headingShape } from "@/blocks/shared/options";

/** At most this many tiles: two rows of six. */
export const CATEGORY_TILES_MAX = 12;

/** Tiles linking to categories, each with Magento's category image (spec 04, section 4.4). */
export const categoryTilesSchema = z.strictObject({
  id: z.string().min(1),
  heading: z.string().max(200),
  categories: categoryRefsSchema.max(CATEGORY_TILES_MAX),
  ...headingShape,
  ...backgroundShape,
});

export type CategoryTilesProps = z.infer<typeof categoryTilesSchema>;
