import { z } from "zod";

import { framedImageSchema, videoSchema } from "@/blocks/fields/schema";
import { buttonSchema, noButton } from "@/blocks/shared/action";
import { headingShape } from "@/blocks/shared/options";

/** The frames the Hero's image can take besides its own 4:3 (#331, D-137). */
export const HERO_ASPECTS = ["16:9", "21:9"] as const;

/**
 * The Hero's stored props (spec 04, section 4.1): the single definition of its data. The fields P3-6
 * added have defaults, so P3-5's trees (`title`, `subtitle`) still validate, and so does a tree saved
 * before the background video (#227), whose poster is `image`, and one saved before #331's options
 * (D-137): its heading `h2` at the start, its frame 4:3, its buttons the signal and the outline one.
 */
export const heroSchema = z.strictObject({
  id: z.string().min(1),
  eyebrow: z.string().max(80).default(""),
  title: z.string().max(200),
  subtitle: z.string().max(500),
  image: framedImageSchema(HERO_ASPECTS).nullable().default(null),
  primary: buttonSchema("primary").default(noButton("primary")),
  secondary: buttonSchema("secondary").default(noButton("secondary")),
  video: videoSchema.nullable().default(null),
  ...headingShape,
});

export type HeroProps = z.infer<typeof heroSchema>;
