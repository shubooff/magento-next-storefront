"use client";

import type { ComponentConfig } from "@puckeditor/core";

import { RichTextView } from "@/blocks/RichText/view";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";
import { backgroundOf } from "@/blocks/shared/options";
import type { Background } from "@/blocks/shared/options";
import { BACKGROUND_FIELD } from "@/blocks/shared/options.editor";

const m = en.blocks.richText;

// Puck passes a rich-text prop to the editor's render as its own inline editor, not as the HTML.
export const richTextEditor: ComponentConfig<Placed<{ body: string; background: Background }>> = {
  label: m.label,
  fields: {
    body: {
      type: "richtext",
      label: m.body,
      options: { textAlign: false },
    },
    background: BACKGROUND_FIELD,
  },
  defaultProps: { body: m.defaultBody, background: "default" },
  render: ({ body, placement, ...props }) => (
    <RichTextView placement={placement} background={backgroundOf(props)}>
      {body}
    </RichTextView>
  ),
};
