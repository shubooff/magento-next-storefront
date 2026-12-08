import { z } from "zod";

import { categoryRefsSchema, linkSchema } from "@/blocks/fields/schema";
import { backgroundShape } from "@/blocks/shared/options";

export const MAX_LIST_LINKS = 12;

/**
 * A heading over a list of links (P3-9): a column of the footer (`storefront-footer`), extra links in
 * the menu (`storefront-nav-extra`; `category` names the top category whose panel shows them, none for
 * every panel), or a list on any page. A link whose label is empty, or whose target is gone, is left
 * out at render.
 */
export const linkListSchema = z.strictObject({
  id: z.string().min(1),
  heading: z.string().max(80),
  links: z
    .array(z.strictObject({ label: z.string().max(80), link: linkSchema.nullable() }))
    .max(MAX_LIST_LINKS),
  category: categoryRefsSchema.max(1),
  ...backgroundShape,
});

export type LinkListProps = z.infer<typeof linkListSchema>;
