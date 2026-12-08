import { z } from "zod";

import { buttonSchema } from "@/blocks/shared/action";
import { headingShape } from "@/blocks/shared/options";

/** A full-width message with a button (spec 04, section 4.4); `tone` picks its surface. */
export const bannerSchema = z.strictObject({
  id: z.string().min(1),
  heading: z.string().max(200),
  text: z.string().max(500),
  action: buttonSchema("secondary"),
  tone: z.enum(["muted", "signal", "inverse"]),
  ...headingShape,
});

export type BannerProps = z.infer<typeof bannerSchema>;
