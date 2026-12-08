import { z } from "zod";

import { categoryRefsSchema, imageSchema, linkSchema } from "@/blocks/fields/schema";

/**
 * An image with a link under it (P3-9): the menu's promotion (`storefront-nav-extra`; `category` names
 * the top category whose panel shows it, none for every panel), or a teaser on any page. It shows
 * only with a label and a link that still resolves.
 */
export const promoSchema = z.strictObject({
  id: z.string().min(1),
  image: imageSchema.nullable(),
  label: z.string().max(80),
  link: linkSchema.nullable(),
  category: categoryRefsSchema.max(1),
});

export type PromoProps = z.infer<typeof promoSchema>;
