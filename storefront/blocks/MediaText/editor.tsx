"use client";

import type { ComponentConfig } from "@puckeditor/core";

import { MEDIA_TEXT_ASPECTS } from "@/blocks/MediaText/schema";
import type { MediaTextProps } from "@/blocks/MediaText/schema";
import { ProductPrices } from "@/blocks/MediaText/prices";
import { MediaTextView } from "@/blocks/MediaText/view";
import type { ProductRef } from "@/blocks/fields/schema";
import { imageField, productPickerField } from "@/blocks/fields/editor";
import { buttonField } from "@/blocks/shared/action.editor";
import { blockImage } from "@/blocks/shared/media";
import {
  editorMetadata,
  editorTranslate,
  EditorMissing,
  missingNames,
  previewAction,
  usePreviewProducts,
} from "@/blocks/shared/preview.editor";
import type { EditorMetadata } from "@/blocks/shared/preview.editor";
import { noButton } from "@/blocks/shared/action";
import { backgroundOf, headingOptions } from "@/blocks/shared/options";
import { BACKGROUND_FIELD, HEADING_DEFAULTS, HEADING_FIELDS } from "@/blocks/shared/options.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import { en } from "@/messages/en";

const m = en.blocks.mediaText;

/** The block's products on the canvas: the shop's own tiles for their names and prices. */
function PreviewPrices({
  products,
  metadata,
}: {
  products: readonly ProductRef[];
  metadata: EditorMetadata;
}) {
  const { items, missing } = usePreviewProducts(products);
  const names = missingNames(
    products,
    missing,
    (ref) => ref.sku,
    (ref) => `${ref.name} (${ref.sku})`,
  );
  return (
    <EditorMissing names={names}>
      <ProductPrices products={items} money={metadata.money} t={editorTranslate()} />
    </EditorMissing>
  );
}

export const mediaTextEditor: ComponentConfig<Placed<Omit<MediaTextProps, "id">>> = {
  label: m.label,
  fields: {
    image: imageField({ label: en.blocks.fields.image, frame: "3:2", aspects: MEDIA_TEXT_ASPECTS }),
    imagePosition: {
      type: "radio",
      label: m.imagePosition,
      options: [
        { label: m.imageStart, value: "start" },
        { label: m.imageEnd, value: "end" },
      ],
    },
    heading: { type: "text", label: en.blocks.fields.heading },
    ...HEADING_FIELDS,
    text: { type: "textarea", label: m.text },
    products: productPickerField({ label: m.products }),
    action: buttonField(m.action, "secondary"),
    background: BACKGROUND_FIELD,
  },
  defaultProps: {
    image: null,
    imagePosition: "start",
    heading: m.defaultHeading,
    text: "",
    action: noButton("secondary"),
    products: [],
    ...HEADING_DEFAULTS,
    background: "default",
  },
  render: ({
    puck,
    image,
    imagePosition,
    heading,
    text,
    action,
    products,
    placement,
    ...props
  }) => (
    <MediaTextView
      headingStyle={headingOptions(props)}
      background={backgroundOf(props)}
      placement={placement}
      image={blockImage(image ?? null, editorMetadata(puck).mediaOrigin)}
      imagePosition={imagePosition}
      heading={heading}
      text={text}
      action={previewAction(action)}
      details={
        products && products.length > 0 ? (
          <PreviewPrices products={products} metadata={editorMetadata(puck)} />
        ) : null
      }
    />
  ),
};
