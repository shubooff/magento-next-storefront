"use client";

import type { ComponentConfig } from "@puckeditor/core";

import type { ProductCarouselProps } from "@/blocks/ProductCarousel/schema";
import { ProductCarouselView } from "@/blocks/ProductCarousel/view";
import { productPickerField } from "@/blocks/fields/editor";
import { actionField } from "@/blocks/shared/action.editor";
import {
  EditorEmpty,
  editorMetadata,
  editorTranslate,
  previewAction,
  EditorMissing,
  missingNames,
  usePreviewProducts,
} from "@/blocks/shared/preview.editor";
import type { EditorMetadata } from "@/blocks/shared/preview.editor";
import type { Action } from "@/blocks/shared/action";
import type { ProductRef } from "@/blocks/fields/schema";
import { NO_ACTION } from "@/blocks/shared/action";
import type { Placed } from "@/blocks/shared/placement.editor";
import { backgroundOf, headingOptions } from "@/blocks/shared/options";
import type { Background, HeadingOptions } from "@/blocks/shared/options";
import {
  BACKGROUND_FIELD,
  HEADING_DEFAULTS,
  HEADING_FIELDS,
  PER_ROW_FIELD,
} from "@/blocks/shared/options.editor";
import { perRowOf } from "@/blocks/shared/per-row";
import type { PerRow } from "@/blocks/shared/per-row";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { en } from "@/messages/en";

const m = en.blocks.productCarousel;

function CarouselPreview({
  heading,
  products,
  viewAll,
  metadata,
  placement,
  headingStyle,
  background,
  perRow,
}: {
  heading: string;
  products: readonly ProductRef[];
  viewAll: Action | undefined;
  metadata: EditorMetadata;
  placement?: BlockPlacement;
  headingStyle: HeadingOptions;
  background: Background;
  perRow: PerRow;
}) {
  const { items: tiles, missing } = usePreviewProducts(products);
  const names = missingNames(
    products,
    missing,
    (ref) => ref.sku,
    (ref) => `${ref.name} (${ref.sku})`,
  );
  return (
    <EditorMissing names={names} placement={placement}>
      {tiles.length === 0 ? (
        <EditorEmpty block={m.label} placement={placement} />
      ) : (
        <ProductCarouselView
          placement={placement}
          heading={heading}
          products={tiles}
          viewAll={previewAction(viewAll)}
          money={metadata.money}
          t={editorTranslate()}
          headingStyle={headingStyle}
          background={background}
          perRow={perRow}
        />
      )}
    </EditorMissing>
  );
}

export const productCarouselEditor: ComponentConfig<Placed<Omit<ProductCarouselProps, "id">>> = {
  label: m.label,
  fields: {
    heading: { type: "text", label: en.blocks.fields.heading },
    ...HEADING_FIELDS,
    products: productPickerField({ label: en.blocks.fields.products }),
    viewAll: actionField(m.viewAll),
    perRow: PER_ROW_FIELD,
    background: BACKGROUND_FIELD,
  },
  defaultProps: {
    heading: "",
    products: [],
    viewAll: NO_ACTION,
    ...HEADING_DEFAULTS,
    perRow: 4,
    background: "default",
  },
  render: ({ puck, heading, products, viewAll, placement, ...props }) => (
    <CarouselPreview
      heading={heading}
      products={products ?? []}
      viewAll={viewAll}
      metadata={editorMetadata(puck)}
      placement={placement}
      headingStyle={headingOptions(props)}
      background={backgroundOf(props)}
      perRow={perRowOf(props)}
    />
  ),
};
