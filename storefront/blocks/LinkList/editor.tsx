"use client";

import type { ComponentConfig } from "@puckeditor/core";

import { categoryPickerField, linkField } from "@/blocks/fields/editor";
import type { LinkListProps } from "@/blocks/LinkList/schema";
import { MAX_LIST_LINKS } from "@/blocks/LinkList/schema";
import { LinkListView } from "@/blocks/LinkList/view";
import {
  EditorEmpty,
  editorMetadata,
  editorTranslate,
  previewAction,
} from "@/blocks/shared/preview.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";
import { backgroundOf } from "@/blocks/shared/options";
import { BACKGROUND_FIELD } from "@/blocks/shared/options.editor";

const m = en.blocks.linkList;

export const linkListEditor: ComponentConfig<Placed<Omit<LinkListProps, "id">>> = {
  label: m.label,
  fields: {
    heading: { type: "text", label: en.blocks.fields.heading },
    links: {
      type: "array",
      label: m.links,
      max: MAX_LIST_LINKS,
      arrayFields: {
        label: { type: "text", label: m.linkLabel },
        link: linkField({ label: en.blocks.fields.link }),
      },
      defaultItemProps: { label: "", link: null },
      getItemSummary: (item) => item.label || m.linkLabel,
    },
    category: categoryPickerField({ label: m.category, max: 1 }),
    background: BACKGROUND_FIELD,
  },
  defaultProps: { heading: "", links: [], category: [], background: "default" },
  // A slot's list is drawn by the shop's chrome, which gives it no background (D-137).
  resolveFields: (_data, { fields, metadata }) =>
    (metadata as { slot?: unknown } | undefined)?.slot
      ? { ...fields, background: { ...fields.background, visible: false } }
      : fields,
  render: ({ puck, heading, links, placement, ...props }) => {
    const shown = (links ?? []).flatMap((link) => previewAction(link) ?? []);
    if (shown.length === 0) return <EditorEmpty block={m.label} placement={placement} />;
    // A slot's list is a footer column or the menu's links, which have no heading of their own but
    // follow "All {category}"; a page's is the box (D-108).
    const { slot } = editorMetadata(puck);
    const [category] = props.category ?? [];
    // "All …" for a list without a category, which every panel shows.
    const menuHeading = editorTranslate()("header.allIn", {
      category: category ? category.name || category.uid : "…",
    });
    return (
      <LinkListView
        placement={placement}
        heading={slot === "navExtra" ? menuHeading : heading.trim()}
        links={shown}
        variant={slot ? "column" : "box"}
        background={backgroundOf(props)}
      />
    );
  },
};
