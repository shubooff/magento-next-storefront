import { z } from "zod";

import { framedImageSchema, productRefsSchema } from "@/blocks/fields/schema";
import { buttonSchema } from "@/blocks/shared/action";
import { backgroundShape, headingShape } from "@/blocks/shared/options";

/**
 * An image beside a heading, a paragraph or two, its products with their prices and a button (spec
 * 04, section 4.4). `products` came with DS-11 (the Studio board's prices) and has a default, so trees
 * saved before it still validate.
 */
/** The frames besides its own 3:2 (#331, D-137). */
export const MEDIA_TEXT_ASPECTS = ["4:5", "1:1", "4:3"] as const;

export const mediaTextSchema = z.strictObject({
  id: z.string().min(1),
  image: framedImageSchema(MEDIA_TEXT_ASPECTS).nullable(),
  imagePosition: z.enum(["start", "end"]),
  heading: z.string().max(200),
  text: z.string().max(2000),
  action: buttonSchema("secondary"),
  products: productRefsSchema.default([]),
  ...headingShape,
  ...backgroundShape,
});

export type MediaTextProps = z.infer<typeof mediaTextSchema>;
