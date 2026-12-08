import { z } from "zod";

import { linkSchema } from "@/blocks/fields/schema";

/** A block's call to action: a label and a link; shown only with both, and while the link resolves. */
export const actionSchema = z.strictObject({
  label: z.string().max(80),
  link: linkSchema.nullable(),
});

export type Action = z.infer<typeof actionSchema>;

/** An action with no link, as a new block starts. */
export const NO_ACTION: Action = { label: "", link: null };

/**
 * A button's look (#331, D-137): the design system's signal button, its outline button, or an
 * underlined link. Only the actions a block draws as a button have one; a link in a line of text
 * (a Notice's) or in a heading row (a carousel's "View all") stays a link.
 */
export const BUTTON_STYLES = ["primary", "secondary", "link"] as const;
export type ButtonStyle = (typeof BUTTON_STYLES)[number];

/**
 * A button's stored props: an action with its style, which defaults to the look the block gave that
 * button before #331 (`style`), so a tree saved before it renders unchanged.
 */
export function buttonSchema(style: ButtonStyle) {
  return actionSchema.extend({ style: z.enum(BUTTON_STYLES).default(style) });
}

export type ButtonAction = Action & { readonly style: ButtonStyle };

/** A button with no link, as a new block starts, in its slot's default style. */
export function noButton(style: ButtonStyle): ButtonAction {
  return { ...NO_ACTION, style };
}
