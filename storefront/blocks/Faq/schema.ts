import { z } from "zod";
import { backgroundShape, headingShape } from "@/blocks/shared/options";

/**
 * Questions with plain-text answers (spec 04, section 4.4). An item whose question is still empty (Puck's
 * Add makes one) is valid and left out at render, so one unfinished item never drops the whole block.
 */
export const faqSchema = z.strictObject({
  id: z.string().min(1),
  heading: z.string().max(200),
  items: z
    .array(z.strictObject({ question: z.string().max(300), answer: z.string().max(4000) }))
    .max(40),
  ...headingShape,
  ...backgroundShape,
});

export type FaqProps = z.infer<typeof faqSchema>;
