"use client";

import { cn } from "cn";

import type { ComponentConfig } from "@puckeditor/core";

import { categoryPickerField, imageField, linkField } from "@/blocks/fields/editor";
import type { PromoProps } from "@/blocks/Promo/schema";
import { PromoView } from "@/blocks/Promo/view";
import { blockImage } from "@/blocks/shared/media";
import { EditorEmpty, editorMetadata, previewAction } from "@/blocks/shared/preview.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";

const m = en.blocks.promo;

export const promoEditor: ComponentConfig<Placed<Omit<PromoProps, "id">>> = {
  label: m.label,
  fields: {
    image: imageField({ label: en.blocks.fields.image }),
    label: { type: "text", label: m.text },
    link: linkField({ label: en.blocks.fields.link }),
    category: categoryPickerField({ label: m.category, max: 1 }),
  },
  defaultProps: { image: null, label: "", link: null, category: [] },
  render: ({ puck, image, label, link, placement }) => {
    const action = previewAction({ label, link });
    if (!action) return <EditorEmpty block={m.label} placement={placement} />;
    return (
      <div data-width={placement?.width} className={cn(placement?.className, "max-w-xs")}>
        <PromoView
          image={blockImage(image ?? null, editorMetadata(puck).mediaOrigin)}
          action={action}
        />
      </div>
    );
  },
};
