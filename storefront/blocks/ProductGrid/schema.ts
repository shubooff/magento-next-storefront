import { z } from "zod";

import { categoryRefsSchema, productRefsSchema } from "@/blocks/fields/schema";
import { BLOCK_PRODUCTS_MAX } from "@/lib/catalog/types";
import { backgroundShape, headingShape } from "@/blocks/shared/options";
import { perRowShape } from "@/blocks/shared/per-row";

/**
 * A grid of products (spec 04, section 4.4): the chosen products (at most 48), or a category's first
 * `count` products in the chosen order. Both sources are kept, so switching back loses nothing.
 */
export const productGridSchema = z.strictObject({
  id: z.string().min(1),
  heading: z.string().max(200),
  source: z.enum(["products", "category"]),
  products: productRefsSchema,
  /** The category picker's list, holding at most one. */
  category: categoryRefsSchema.max(1),
  sort: z.enum(["position", "name", "price-asc", "price-desc"]),
  count: z.number().int().min(1).max(BLOCK_PRODUCTS_MAX),
  ...headingShape,
  ...backgroundShape,
  ...perRowShape,
});

export type ProductGridProps = z.infer<typeof productGridSchema>;
