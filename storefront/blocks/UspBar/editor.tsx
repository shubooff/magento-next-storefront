"use client";

import type { ComponentConfig } from "@puckeditor/core";

import type { UspBarProps } from "@/blocks/UspBar/schema";
import { EditorEmpty } from "@/blocks/shared/preview.editor";
import { UspBarView } from "@/blocks/UspBar/view";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";

const m = en.blocks.uspBar;

export const uspBarEditor: ComponentConfig<Placed<Omit<UspBarProps, "id">>> = {
  label: m.label,
  fields: {
    items: {
      type: "array",
      label: m.items,
      max: 4,
      arrayFields: {
        icon: {
          type: "select",
          label: m.icon,
          options: [
            { label: m.iconCheck, value: "check" },
            { label: m.iconTruck, value: "truck" },
            { label: m.iconReturn, value: "return" },
            { label: m.iconLock, value: "lock" },
            { label: m.iconChat, value: "chat" },
          ],
        },
        text: { type: "text", label: m.text },
      },
      defaultItemProps: { icon: "check", text: "" },
      getItemSummary: (item) => item.text || m.text,
    },
  },
  defaultProps: { items: [] },
  render: ({ items, placement }) => {
    const shown = (items ?? []).filter((item) => item.text.trim());
    if (shown.length === 0) return <EditorEmpty block={m.label} placement={placement} />;
    return <UspBarView items={shown} label={m.list} placement={placement} />;
  },
};
