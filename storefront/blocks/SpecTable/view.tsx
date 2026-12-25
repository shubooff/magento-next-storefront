import { useId } from "react";

import type { SpecTableProps } from "@/blocks/SpecTable/schema";
import { cn } from "cn";

import { DEFAULT_HEADING, surface } from "@/blocks/shared/options";
import type { Background, HeadingOptions } from "@/blocks/shared/options";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { BLOCK_HEADING, FULL_MEASURE } from "@/blocks/shared/styles";
import { anchorId } from "@/lib/html/anchor";

/**
 * The table (the CmsPage boards' size guide, DS-11): figures in the mono face, the column headings
 * in the sans face, in a hairline box that scrolls sideways on narrow screens; the caption is a
 * muted note under the box that describes the table.
 */
export function SpecTableView({
  heading,
  caption,
  columns,
  rows,
  headingStyle = DEFAULT_HEADING,
  background = "default",
  placement,
}: Pick<SpecTableProps, "heading" | "caption" | "columns" | "rows"> & {
  headingStyle?: HeadingOptions;
  background?: Background;
  placement?: BlockPlacement;
}) {
  const captionId = useId();
  // The table's name: its heading, else its caption.
  const name = `${heading ?? ""}`.trim() || `${caption ?? ""}`.trim() || undefined;
  if (rows.length === 0) return null;
  const Heading = headingStyle.level;
  const fill = surface(background);
  return (
    <section
      data-block="spec-table"
      id={placement?.id}
      data-width={placement?.width}
      data-surface={fill["data-surface"]}
      className={cn(
        placement?.className,
        fill.className,
        "flex max-w-190 flex-col gap-2.5",
        FULL_MEASURE,
      )}
    >
      {heading ? (
        <Heading
          id={anchorId(heading)}
          className={cn(BLOCK_HEADING, headingStyle.align === "center" && "text-center")}
        >
          {heading}
        </Heading>
      ) : null}
      {/* Focusable, so a keyboard can scroll it sideways when it is wider than the screen; a region
          named as the table is, so landing on it says what it holds. */}
      <div
        tabIndex={0}
        role={name ? "region" : undefined}
        aria-label={name}
        className="overflow-x-auto border outline-none focus-visible:focus-ring"
      >
        <table
          aria-label={name}
          aria-describedby={caption ? captionId : undefined}
          className="figure w-full min-w-120 border-collapse text-sm"
        >
          <thead>
            <tr className="text-left">
              {columns.map((column, index) => (
                <th key={index} scope="col" className="px-3 py-2 font-sans font-semibold">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t">
                {columns.map((_, index) => {
                  const value = row.cells[index]?.value ?? "";
                  return index === 0 ? (
                    <th key={index} scope="row" className="px-3 py-2 text-left font-normal">
                      {value}
                    </th>
                  ) : (
                    <td key={index} className="px-3 py-2">
                      {value}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption ? (
        <p id={captionId} className="text-xs leading-5 text-muted-foreground">
          {caption}
        </p>
      ) : null}
    </section>
  );
}
