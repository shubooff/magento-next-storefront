"use client";

import type { ComponentConfig } from "@puckeditor/core";

import { CATEGORY_TILES_MAX } from "@/blocks/CategoryTiles/schema";
import type { CategoryTilesProps } from "@/blocks/CategoryTiles/schema";
import { CategoryTilesView } from "@/blocks/CategoryTiles/view";
import { categoryPickerField } from "@/blocks/fields/editor";
import type { CategoryRef } from "@/blocks/fields/schema";
import {
  EditorEmpty,
  EditorMissing,
  missingNames,
  usePreviewCategories,
} from "@/blocks/shared/preview.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { en } from "@/messages/en";
import { backgroundOf, headingOptions } from "@/blocks/shared/options";
import type { Background, HeadingOptions } from "@/blocks/shared/options";
import { BACKGROUND_FIELD, HEADING_DEFAULTS, HEADING_FIELDS } from "@/blocks/shared/options.editor";

function TilesPreview({
  heading,
  categories,
  placement,
  headingStyle,
  background,
}: {
  heading: string;
  categories: readonly CategoryRef[];
  placement?: BlockPlacement;
  headingStyle: HeadingOptions;
  background: Background;
}) {
  const { items: tiles, missing } = usePreviewCategories(categories);
  const names = missingNames(
    categories,
    missing,
    (ref) => ref.uid,
    (ref) => ref.name,
  );
  return (
    <EditorMissing names={names} placement={placement}>
      {tiles.length === 0 ? (
        <EditorEmpty block={en.blocks.categoryTiles.label} placement={placement} />
      ) : (
        <CategoryTilesView
          heading={heading}
          categories={tiles}
          placement={placement}
          headingStyle={headingStyle}
          background={background}
        />
      )}
    </EditorMissing>
  );
}

export const categoryTilesEditor: ComponentConfig<Placed<Omit<CategoryTilesProps, "id">>> = {
  label: en.blocks.categoryTiles.label,
  fields: {
    heading: { type: "text", label: en.blocks.fields.heading },
    ...HEADING_FIELDS,
    categories: categoryPickerField({
      label: en.blocks.fields.categories,
      max: CATEGORY_TILES_MAX,
    }),
    background: BACKGROUND_FIELD,
  },
  defaultProps: { heading: "", categories: [], ...HEADING_DEFAULTS, background: "default" },
  render: ({ heading, categories, placement, ...props }) => (
    <TilesPreview
      heading={heading}
      categories={categories ?? []}
      placement={placement}
      headingStyle={headingOptions(props)}
      background={backgroundOf(props)}
    />
  ),
};
