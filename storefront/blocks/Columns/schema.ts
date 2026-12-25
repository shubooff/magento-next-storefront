import { z } from "zod";

/** The slot fields of Columns: each holds blocks of its own (spec 04, section 4.1). */
export const COLUMN_SLOTS = ["first", "second", "third"] as const;

/** The space between the columns from md, the scale of a block's own space (#332, D-241). */
export const COLUMN_GAPS = ["m", "s", "l"] as const;
export type ColumnsGap = (typeof COLUMN_GAPS)[number];
/** Where a column shorter than its neighbour stands from md. */
export const COLUMN_ALIGNS = ["start", "center"] as const;
export type ColumnsAlign = (typeof COLUMN_ALIGNS)[number];

/**
 * Two or three columns of blocks side by side from md, stacked below it (spec 04, section 4.4). The
 * schema holds the layout; the registry names the slots, whose blocks are validated in turn. The
 * third column is shown only in the "thirds" layout. `gap` and `align` default to the look before #332.
 */
export const columnsSchema = z.strictObject({
  id: z.string().min(1),
  layout: z.enum(["halves", "thirds", "wide-start", "wide-end"]),
  gap: z.enum(COLUMN_GAPS).default("m"),
  align: z.enum(COLUMN_ALIGNS).default("start"),
});

export type ColumnsLayout = z.infer<typeof columnsSchema>["layout"];

export type ColumnsProps = z.infer<typeof columnsSchema>;
