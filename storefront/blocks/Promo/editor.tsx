"use client";

import { cn } from "cn";

import type { ComponentConfig } from "@puckeditor/core";

import { categoryPickerField, imageField, linkField } from "@/blocks/fields/editor";
import type { PromoProps } from "@/blocks/Promo/schema";
import { PromoView } from "@/blocks/Promo/view";
import { blockImage } from "@/blocks/shared/media";
import { EditorEmpty, editorMetadata, previewAction } from "@/blocks/shared/preview.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import { IMAGE_SIZES } from "@/lib/image/sizes";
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
    const { mediaOrigin, slot } = editorMetadata(puck);
    const picture = blockImage(image ?? null, mediaOrigin);
    // The menu's promotion, about as wide as its panel's column; on a page, the shop's own box.
    return slot ? (
      <div data-width={placement?.width} className={cn(placement?.className, "max-w-xs")}>
        <PromoView image={picture} action={action} />
      </div>
    ) : (
      <PromoView image={picture} action={action} sizes={IMAGE_SIZES.block} placement={placement} />
    );
  },
};
