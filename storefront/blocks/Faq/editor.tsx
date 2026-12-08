"use client";

import type { ComponentConfig } from "@puckeditor/core";

import type { FaqProps } from "@/blocks/Faq/schema";
import { FaqView } from "@/blocks/Faq/view";
import { EditorEmpty } from "@/blocks/shared/preview.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";
import { backgroundOf, headingOptions } from "@/blocks/shared/options";
import { BACKGROUND_FIELD, HEADING_DEFAULTS, HEADING_FIELDS } from "@/blocks/shared/options.editor";

const m = en.blocks.faq;

export const faqEditor: ComponentConfig<Placed<Omit<FaqProps, "id">>> = {
  label: m.label,
  fields: {
    heading: { type: "text", label: en.blocks.fields.heading },
    ...HEADING_FIELDS,
    items: {
      type: "array",
      label: m.items,
      max: 40,
      arrayFields: {
        question: { type: "text", label: m.question },
        answer: { type: "textarea", label: m.answer },
      },
      defaultItemProps: { question: "", answer: "" },
      getItemSummary: (item) => item.question || m.question,
    },
    background: BACKGROUND_FIELD,
  },
  defaultProps: { heading: "", items: [], ...HEADING_DEFAULTS, background: "default" },
  render: ({ heading, items, placement, ...props }) => {
    const shown = (items ?? []).filter((item) => item.question.trim());
    if (shown.length === 0) return <EditorEmpty block={m.label} placement={placement} />;
    return (
      <FaqView
        heading={heading}
        items={shown}
        placement={placement}
        headingStyle={headingOptions(props)}
        background={backgroundOf(props)}
      />
    );
  },
};
