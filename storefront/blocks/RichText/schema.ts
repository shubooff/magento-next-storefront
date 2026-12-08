import { z } from "zod";
import { backgroundShape } from "@/blocks/shared/options";

/**
 * Rich text (spec 04, section 4.3): HTML from Puck's rich-text field, rendered on the live site
 * through the sanitiser (section 9). Its field is in the editor config only, so Puck's rich-text
 * renderer stays out of shop bundles.
 */
export const richTextSchema = z.strictObject({
  id: z.string().min(1),
  body: z.string().max(50_000),
  ...backgroundShape,
});

export type RichTextProps = z.infer<typeof richTextSchema>;
