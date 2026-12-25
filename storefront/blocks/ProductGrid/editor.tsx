"use client";

import type { ComponentConfig } from "@puckeditor/core";

import type { ProductGridProps } from "@/blocks/ProductGrid/schema";
import { ProductGridPlaceholder, ProductGridView } from "@/blocks/ProductGrid/view";
import { categoryPickerField, productPickerField } from "@/blocks/fields/editor";
import {
  EditorEmpty,
  editorMetadata,
  editorTranslate,
  EditorMissing,
  missingNames,
  usePreviewProducts,
} from "@/blocks/shared/preview.editor";
import type { EditorMetadata } from "@/blocks/shared/preview.editor";
import type { ProductRef } from "@/blocks/fields/schema";
import { BLOCK_PRODUCTS_MAX } from "@/lib/catalog/types";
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

const m = en.blocks.productGrid;

function GridPreview({
  heading,
  products,
  metadata,
  placement,
  headingStyle,
  background,
  perRow,
}: {
  heading: string;
  products: readonly ProductRef[];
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
        <ProductGridView
          placement={placement}
          heading={heading}
          products={tiles}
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

export const productGridEditor: ComponentConfig<Placed<Omit<ProductGridProps, "id">>> = {
  label: m.label,
  fields: {
    heading: { type: "text", label: en.blocks.fields.heading },
    ...HEADING_FIELDS,
    source: {
      type: "radio",
      label: m.source,
      options: [
        { label: m.sourceProducts, value: "products" },
        { label: m.sourceCategory, value: "category" },
      ],
    },
    products: productPickerField({ label: en.blocks.fields.products }),
    category: categoryPickerField({ label: m.category, max: 1 }),
    sort: {
      type: "select",
      label: m.sort,
      options: [
        { label: m.sortPosition, value: "position" },
        { label: m.sortName, value: "name" },
        { label: m.sortPriceAsc, value: "price-asc" },
        { label: m.sortPriceDesc, value: "price-desc" },
      ],
    },
    count: { type: "number", label: m.count, min: 1, max: BLOCK_PRODUCTS_MAX },
    perRow: PER_ROW_FIELD,
    background: BACKGROUND_FIELD,
  },
  defaultProps: {
    heading: "",
    source: "products",
    products: [],
    category: [],
    sort: "position",
    count: 8,
    ...HEADING_DEFAULTS,
    perRow: 4,
    background: "default",
  },
  resolveFields: (data, { fields }) => {
    const category = data.props.source === "category";
    return {
      ...fields,
      products: { ...fields.products, visible: !category },
      category: { ...fields.category, visible: category },
      sort: { ...fields.sort, visible: category },
      count: { ...fields.count, visible: category },
    };
  },
  render: ({ puck, heading, source, products, category, count, placement, ...props }) => {
    const headingStyle = headingOptions(props);
    const background = backgroundOf(props);
    const perRow = perRowOf(props);
    if (source === "category") {
      return category && category.length > 0 ? (
        <ProductGridPlaceholder
          heading={heading}
          count={count}
          placement={placement}
          headingStyle={headingStyle}
          background={background}
          perRow={perRow}
        />
      ) : (
        <EditorEmpty block={m.label} placement={placement} />
      );
    }
    return (
      <GridPreview
        heading={heading}
        products={products ?? []}
        metadata={editorMetadata(puck)}
        placement={placement}
        headingStyle={headingStyle}
        background={background}
        perRow={perRow}
      />
    );
  },
};
