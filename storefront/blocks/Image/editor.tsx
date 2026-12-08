"use client";

import type { ComponentConfig } from "@puckeditor/core";

import { imageField, linkField } from "@/blocks/fields/editor";
import type { ImageBlockProps } from "@/blocks/Image/schema";
import { ImageView } from "@/blocks/Image/view";
import { blockImage } from "@/blocks/shared/media";
import { EditorEmpty, editorMetadata, previewHref } from "@/blocks/shared/preview.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";

const m = en.blocks.image;

export const imageEditor: ComponentConfig<Placed<Omit<ImageBlockProps, "id">>> = {
  label: m.label,
  fields: {
    // Drawn at its own proportions, never cropped: no focal point (D-137).
    image: imageField({ label: en.blocks.fields.image, focus: false }),
    caption: { type: "textarea", label: m.caption },
    link: linkField({ label: en.blocks.fields.link }),
  },
  defaultProps: { image: null, caption: "", link: null },
  render: ({ puck, image, caption, link, placement }) => {
    const resolved = blockImage(image ?? null, editorMetadata(puck).mediaOrigin);
    if (!resolved) return <EditorEmpty block={m.label} placement={placement} />;
    return (
      <ImageView
        image={resolved}
        caption={caption}
        href={previewHref(link ?? null)}
        placement={placement}
      />
    );
  },
};
