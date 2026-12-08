import { z } from "zod";

import { actionSchema } from "@/blocks/shared/action";

/**
 * A short line of text with an optional link after it (P3-9): the announcement bar
 * (`storefront-announcement`) and the product page's delivery note (`storefront-delivery-note`), or a
 * notice on any page. Amounts of money in it are set in the figure face.
 */
export const noticeSchema = z.strictObject({
  id: z.string().min(1),
  text: z.string().max(300),
  action: actionSchema,
});

export type NoticeProps = z.infer<typeof noticeSchema>;
