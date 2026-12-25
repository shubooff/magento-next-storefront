import type { Field } from "@puckeditor/core";

import type { Background, HeadingAlign, HeadingLevel } from "@/blocks/shared/options";
import { PER_ROW } from "@/blocks/shared/per-row";
import type { PerRow } from "@/blocks/shared/per-row";
import { en } from "@/messages/en";

// The editor's fields for a block's heading level and alignment and its background (#331, D-137).
// Each list starts with the stored default: Puck's select shows its first option for a block saved
// before #331, which has none, and that option is what the shop draws for it.

const m = en.blocks.options;

const headingLevel: Field<HeadingLevel> = {
  type: "select",
  label: m.headingLevel,
  options: [
    { label: m.h2, value: "h2" },
    { label: m.h3, value: "h3" },
  ],
};

const headingAlign: Field<HeadingAlign> = {
  type: "select",
  label: m.headingAlign,
  options: [
    { label: m.start, value: "start" },
    { label: m.center, value: "center" },
  ],
};

/** The two heading fields, to sit right after the block's heading field. */
export const HEADING_FIELDS = { headingLevel, headingAlign };

/** A new block's heading options: the look before #331. */
export const HEADING_DEFAULTS = { headingLevel: "h2", headingAlign: "start" } as const;

/** A section block's background: the page's, muted or inverse (never the signal colour). */
export const BACKGROUND_FIELD: Field<Background> = {
  type: "select",
  label: m.background,
  options: [
    { label: m.backgroundDefault, value: "default" },
    { label: m.backgroundMuted, value: "muted" },
    { label: m.backgroundInverse, value: "inverse" },
  ],
};

/** The products side by side on wide screens (#332, D-241). */
export const PER_ROW_FIELD: Field<PerRow> = {
  type: "select",
  label: m.perRow,
  options: PER_ROW.map((value) => ({ label: String(value), value })),
};
