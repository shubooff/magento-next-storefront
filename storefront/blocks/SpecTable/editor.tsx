"use client";

import type { ComponentConfig } from "@puckeditor/core";

import type { SpecTableProps } from "@/blocks/SpecTable/schema";
import { EditorEmpty } from "@/blocks/shared/preview.editor";
import { SpecTableView } from "@/blocks/SpecTable/view";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";
import { backgroundOf, headingOptions } from "@/blocks/shared/options";
import { BACKGROUND_FIELD, HEADING_DEFAULTS, HEADING_FIELDS } from "@/blocks/shared/options.editor";

const m = en.blocks.specTable;

export const specTableEditor: ComponentConfig<Placed<Omit<SpecTableProps, "id">>> = {
  label: m.label,
  fields: {
    heading: { type: "text", label: en.blocks.fields.heading },
    ...HEADING_FIELDS,
    caption: { type: "text", label: m.caption },
    columns: {
      type: "array",
      label: m.columns,
      min: 1,
      max: 8,
      arrayFields: { label: { type: "text", label: m.column } },
      defaultItemProps: { label: "" },
      getItemSummary: (item) => item.label || m.column,
    },
    rows: {
      type: "array",
      label: m.rows,
      max: 60,
      arrayFields: {
        cells: {
          type: "array",
          label: m.cells,
          max: 8,
          arrayFields: { value: { type: "text", label: m.cell } },
          defaultItemProps: { value: "" },
          getItemSummary: (item) => item.value || m.cell,
        },
      },
      defaultItemProps: { cells: [] },
      getItemSummary: (item) => item.cells[0]?.value || m.rows,
    },
    background: BACKGROUND_FIELD,
  },
  defaultProps: {
    heading: "",
    caption: "",
    columns: [{ label: "" }, { label: "" }],
    rows: [{ cells: [{ value: "" }, { value: "" }] }],
    ...HEADING_DEFAULTS,
    background: "default",
  },
  render: ({ heading, caption, columns, rows, placement, ...props }) =>
    rows && rows.length > 0 ? (
      <SpecTableView
        heading={heading}
        caption={caption}
        columns={columns ?? []}
        rows={rows}
        placement={placement}
        headingStyle={headingOptions(props)}
        background={backgroundOf(props)}
      />
    ) : (
      <EditorEmpty block={m.label} placement={placement} />
    ),
};
