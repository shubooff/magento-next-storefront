import { z } from "zod";

import { imageSchema, linkSchema } from "@/blocks/fields/schema";

/**
 * An image on its own (P3-12, D-114): an uploaded image, an optional plain-text caption and an
 * optional link. Convert to visual makes one for each image of a page's HTML (spec 04, section 3.6);
 * an editor can also add it by hand.
 */
export const imageBlockSchema = z.strictObject({
  id: z.string().min(1),
  // Drawn at its own proportions, never cropped, so a focal point has nothing to keep in view.
  image: imageSchema.omit({ focus: true }).nullable(),
  caption: z.string().max(300),
  link: linkSchema.nullable(),
});

export type ImageBlockProps = z.infer<typeof imageBlockSchema>;
