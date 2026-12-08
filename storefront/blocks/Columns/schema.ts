import { z } from "zod";

/** The slot fields of Columns: each holds blocks of its own (spec 04, section 4.1). */
export const COLUMN_SLOTS = ["first", "second", "third"] as const;

/**
 * Two or three columns of blocks side by side from md, stacked below it (spec 04, section 4.4). The
 * schema holds the layout; the registry names the slots, whose blocks are validated in turn. The
 * third column is shown only in the "thirds" layout.
 */
export const columnsSchema = z.strictObject({
  id: z.string().min(1),
  layout: z.enum(["halves", "thirds", "wide-start", "wide-end"]),
});

export type ColumnsLayout = z.infer<typeof columnsSchema>["layout"];
