import { z } from "zod";

import { productRefsSchema } from "@/blocks/fields/schema";
import { actionSchema } from "@/blocks/shared/action";
import { backgroundShape, headingShape } from "@/blocks/shared/options";
import { perRowShape } from "@/blocks/shared/per-row";

/** A row of products that scrolls sideways (spec 04, section 4.4): at most 48 references. */
export const productCarouselSchema = z.strictObject({
  id: z.string().min(1),
  heading: z.string().max(200),
  products: productRefsSchema,
  viewAll: actionSchema,
  ...headingShape,
  ...backgroundShape,
  ...perRowShape,
});

export type ProductCarouselProps = z.infer<typeof productCarouselSchema>;
