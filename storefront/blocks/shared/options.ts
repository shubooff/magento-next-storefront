import { z } from "zod";

// A block's heading level and alignment, and a section block's background (#331, D-137; spec 04,
// section 4.4): choices from the design system, never free values. Each default is the look before
// #331, so a stored tree without them renders unchanged. No React or Puck here: the block schemas,
// the views and the editor all use it.

/** A block's heading is an `h2` or an `h3`: the page owns its `h1` (spec 04, section 4.1). */
export const HEADING_LEVELS = ["h2", "h3"] as const;
/** The heading, and the words that go with it in its column, at the start or in the centre. */
export const HEADING_ALIGNS = ["start", "center"] as const;

export type HeadingLevel = (typeof HEADING_LEVELS)[number];
export type HeadingAlign = (typeof HEADING_ALIGNS)[number];

/** The heading level alone: a block whose heading is a label in a row of controls (the BrandStrip). */
export const headingLevelShape = {
  headingLevel: z.enum(HEADING_LEVELS).default("h2"),
};

/** The stored props of a block with a heading, each defaulting to the look before #331. */
export const headingShape = {
  ...headingLevelShape,
  headingAlign: z.enum(HEADING_ALIGNS).default("start"),
};

export type HeadingOptions = { readonly level: HeadingLevel; readonly align: HeadingAlign };

/** The look before #331: an `h2` at the start. */
export const DEFAULT_HEADING: HeadingOptions = { level: "h2", align: "start" };

const pick = <T extends string>(values: readonly T[], value: unknown, fallback: T): T =>
  (values as readonly unknown[]).includes(value) ? (value as T) : fallback;

/**
 * The heading options a view draws, from props that may come straight from the editor (Puck's
 * stored props, not parsed: a block saved before #331 has none). The live site's props are parsed,
 * so there they are always valid.
 */
export function headingOptions(props: {
  readonly headingLevel?: unknown;
  readonly headingAlign?: unknown;
}): HeadingOptions {
  return {
    level: pick(HEADING_LEVELS, props.headingLevel, "h2"),
    align: pick(HEADING_ALIGNS, props.headingAlign, "start"),
  };
}

/**
 * A section block's background: the page's, the design system's muted surface, or the inverse one
 * (the other scheme's tokens, so every text pair inside keeps its tested contrast). The signal colour
 * stays the Banner's: spec 07 section 7 allows it behind large type only, and these blocks carry body
 * text.
 */
export const BACKGROUNDS = ["default", "muted", "inverse"] as const;
export type Background = (typeof BACKGROUNDS)[number];

export const backgroundShape = {
  background: z.enum(BACKGROUNDS).default("default"),
};

export function backgroundOf(props: { readonly background?: unknown }): Background {
  return pick(BACKGROUNDS, props.background, "default");
}

/** The attributes a section block's root takes for its background. */
export type Surface = { readonly "data-surface"?: Background; readonly className: string };

// Literal class names, so Tailwind sees each. The inverse surface's tokens are the other scheme's
// (`[data-surface="inverse"]` in app/styles/tokens.css), so `bg-background` there is the inverse.
const FILL: Readonly<Record<Exclude<Background, "default">, string>> = {
  muted: "bg-muted text-foreground",
  inverse: "bg-background text-foreground",
};

/**
 * Its background's attributes for a block's root, `default` adding nothing. A coloured box never
 * lets its words touch its edge: the Banner's padding inside it (40 px above and below, 24 px at the
 * sides, 40 px from md), the block's own space above and below (D-133) replacing the vertical part on
 * a page where the editor chose one. Full width on a page (`band`), the box spans the window and the
 * sides are the page column's: a band's column draws them itself (`band:px-0`), any other block's
 * padding into the column (`top:page-pad`) wins over these. `box`: a block that is a bordered box of
 * its own (the "On this page" box) takes only the colour; its padding is the box's.
 */
export function surface(
  background: Background,
  { band = false, box = false }: { band?: boolean; box?: boolean } = {},
): Surface {
  if (background === "default") return { className: "" };
  if (box) return { "data-surface": background, className: FILL[background] };
  return {
    "data-surface": background,
    className: [FILL[background], "py-10 px-6 md:px-10", band ? "band:px-0 md:band:px-0" : ""]
      .filter(Boolean)
      .join(" "),
  };
}
