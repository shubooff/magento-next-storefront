"use client";

import type { ComponentConfig } from "@puckeditor/core";

import type { NoticeProps } from "@/blocks/Notice/schema";
import { NoticeText, NoticeView } from "@/blocks/Notice/view";
import { NO_ACTION } from "@/blocks/shared/action";
import { actionField } from "@/blocks/shared/action.editor";
import { EditorEmpty, editorMetadata, previewAction } from "@/blocks/shared/preview.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";

const m = en.blocks.notice;

export const noticeEditor: ComponentConfig<Placed<Omit<NoticeProps, "id">>> = {
  label: m.label,
  fields: {
    text: { type: "textarea", label: m.text },
    action: actionField(m.action),
  },
  defaultProps: { text: "", action: NO_ACTION },
  render: ({ puck, text, action, placement }) => {
    const resolved = previewAction(action);
    if (!text.trim() && !resolved) return <EditorEmpty block={m.label} placement={placement} />;
    // The announcement bar shows the words alone, in its line; a page and the delivery note, the box.
    if (editorMetadata(puck).slot === "announcement") {
      return (
        <span data-block="notice">
          <NoticeText text={text} action={resolved} />
        </span>
      );
    }
    return <NoticeView text={text} action={resolved} placement={placement} />;
  },
};
