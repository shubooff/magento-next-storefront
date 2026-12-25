import type { ReactNode } from "react";

import { cn } from "cn";

import type { ColumnsLayout } from "@/blocks/Columns/schema";
import type { BlockPlacement } from "@/blocks/shared/placement";

const GRIDS: Readonly<Record<ColumnsLayout, string>> = {
  halves: "md:grid-cols-2",
  thirds: "md:grid-cols-3",
  "wide-start": "md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]",
  "wide-end": "md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
};

/** How many of the slots a layout shows. */
export function columnCount(layout: ColumnsLayout): 2 | 3 {
  return layout === "thirds" ? 3 : 2;
}

/** The blocks in one column, stacked with the page's block gap: the class each slot renders with. */
export const COLUMN_STACK = "flex flex-col gap-8";

/** The columns: each child is one column's slot, rendered with COLUMN_STACK. */
export function ColumnsView({
  layout,
  children,
  placement,
}: {
  layout: ColumnsLayout;
  children: readonly ReactNode[];
  placement?: BlockPlacement;
}) {
  return (
    <section
      data-block="columns"
      data-layout={layout}
      id={placement?.id}
      data-width={placement?.width}
      className={cn(placement?.className, "grid gap-8", GRIDS[layout])}
    >
      {children.slice(0, columnCount(layout)).map((column, index) => (
        <div key={index} className="min-w-0">
          {column}
        </div>
      ))}
    </section>
  );
}
