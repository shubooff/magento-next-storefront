import { z } from "zod";
import { backgroundShape, headingShape } from "@/blocks/shared/options";

const cell = z.strictObject({ value: z.string().max(200) });

/**
 * A table of text (spec 04, section 4.4): a size guide, care facts, a comparison. The first column
 * heads each row. Rows with more cells than columns are cut to the columns; fewer are padded.
 */
export const specTableSchema = z.strictObject({
  id: z.string().min(1),
  heading: z.string().max(200),
  caption: z.string().max(300),
  columns: z
    .array(z.strictObject({ label: z.string().max(100) }))
    .min(1)
    .max(8),
  rows: z.array(z.strictObject({ cells: z.array(cell).max(8) })).max(60),
  ...headingShape,
  ...backgroundShape,
});

export type SpecTableProps = z.infer<typeof specTableSchema>;
