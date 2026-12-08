import { z } from "zod";

export const USP_ICONS = ["check", "truck", "return", "lock", "chat"] as const;

/**
 * The shop's promises in one row (spec 04, section 4.4): up to four, each with an icon. An item whose
 * text is still empty is valid and left out at render.
 */
export const uspBarSchema = z.strictObject({
  id: z.string().min(1),
  items: z.array(z.strictObject({ icon: z.enum(USP_ICONS), text: z.string().max(120) })).max(4),
});

export type UspBarProps = z.infer<typeof uspBarSchema>;
