"use client";

import type { ComponentConfig, Config, Slot } from "@puckeditor/core";

import { bannerEditor } from "@/blocks/Banner/editor";
import type { BannerProps } from "@/blocks/Banner/schema";
import { brandStripEditor } from "@/blocks/BrandStrip/editor";
import type { BrandStripProps } from "@/blocks/BrandStrip/schema";
import { imageEditor } from "@/blocks/Image/editor";
import type { ImageBlockProps } from "@/blocks/Image/schema";
import { categoryTilesEditor } from "@/blocks/CategoryTiles/editor";
import type { CategoryTilesProps } from "@/blocks/CategoryTiles/schema";
import { COLUMN_ALIGNS, COLUMN_GAPS } from "@/blocks/Columns/schema";
import type { ColumnsProps } from "@/blocks/Columns/schema";
import { COLUMN_STACK, ColumnsView } from "@/blocks/Columns/view";
import { faqEditor } from "@/blocks/Faq/editor";
import type { FaqProps } from "@/blocks/Faq/schema";
import { heroEditor } from "@/blocks/Hero/editor";
import type { HeroProps } from "@/blocks/Hero/schema";
import { linkListEditor } from "@/blocks/LinkList/editor";
import type { LinkListProps } from "@/blocks/LinkList/schema";
import { mediaTextEditor } from "@/blocks/MediaText/editor";
import type { MediaTextProps } from "@/blocks/MediaText/schema";
import { noticeEditor } from "@/blocks/Notice/editor";
import type { NoticeProps } from "@/blocks/Notice/schema";
import { productCarouselEditor } from "@/blocks/ProductCarousel/editor";
import type { ProductCarouselProps } from "@/blocks/ProductCarousel/schema";
import { productGridEditor } from "@/blocks/ProductGrid/editor";
import type { ProductGridProps } from "@/blocks/ProductGrid/schema";
import { promoEditor } from "@/blocks/Promo/editor";
import type { PromoProps } from "@/blocks/Promo/schema";
import { richTextEditor } from "@/blocks/RichText/editor";
import { specTableEditor } from "@/blocks/SpecTable/editor";
import type { SpecTableProps } from "@/blocks/SpecTable/schema";
import { uspBarEditor } from "@/blocks/UspBar/editor";
import type { UspBarProps } from "@/blocks/UspBar/schema";
import { videoEditor } from "@/blocks/Video/editor";
import { CanvasFrame } from "@/components/editor/canvas-frame";
import { placed } from "@/blocks/shared/placement.editor";
import type { Placed } from "@/blocks/shared/placement.editor";
import type { VideoProps } from "@/blocks/Video/schema";
import type { Background } from "@/blocks/shared/options";
import { en } from "@/messages/en";

// The editor's Puck config (spec 04, section 4.1), for `<Puck>` on the editor canvas. Imported only
// under the `(editor)` route group, so none of it reaches the shop's bundles (`pnpm check:bundles`).
// Each block's `editor.tsx` declares its fields and renders its view with preview data
// (`blocks/shared/preview.editor.tsx`); reference fields come from P3-7's `blocks/fields/editor.tsx`.
// Never `resolveData` for Magento data: Puck saves what it returns.

// Every block's stored props, with its width and space on a page (`placed`, D-133).
type Stored<P> = Placed<Omit<P, "id">>;

type EditorBlocks = {
  Hero: Stored<HeroProps>;
  RichText: Placed<{ body: string; background: Background }>;
  MediaText: Stored<MediaTextProps>;
  ProductCarousel: Stored<ProductCarouselProps>;
  ProductGrid: Stored<ProductGridProps>;
  CategoryTiles: Stored<CategoryTilesProps>;
  SpecTable: Stored<SpecTableProps>;
  Banner: Stored<BannerProps>;
  UspBar: Stored<UspBarProps>;
  Faq: Stored<FaqProps>;
  Video: Stored<VideoProps>;
  Notice: Stored<NoticeProps>;
  LinkList: Stored<LinkListProps>;
  Promo: Stored<PromoProps>;
  BrandStrip: Stored<BrandStripProps>;
  Image: Stored<ImageBlockProps>;
  Columns: Placed<Omit<ColumnsProps, "id"> & { first: Slot; second: Slot; third: Slot }>;
};

const c = en.blocks.columns;

/** A column takes any block but Columns: one level of columns. */
const column = (label: string) => ({ type: "slot" as const, label, disallow: ["Columns"] });

const columnsEditor: ComponentConfig<EditorBlocks["Columns"]> = {
  label: c.label,
  fields: {
    layout: {
      type: "select",
      label: c.layout,
      options: [
        { label: c.halves, value: "halves" },
        { label: c.thirds, value: "thirds" },
        { label: c.wideStart, value: "wide-start" },
        { label: c.wideEnd, value: "wide-end" },
      ],
    },
    gap: {
      type: "select",
      label: c.gap,
      options: COLUMN_GAPS.map((value) => ({ value, label: en.blocks.placement[value] })),
    },
    align: {
      type: "select",
      label: c.align,
      options: COLUMN_ALIGNS.map((value) => ({ value, label: c.aligns[value] })),
    },
    first: column(c.first),
    second: column(c.second),
    third: column(c.third),
  },
  defaultProps: { layout: "halves", gap: "m", align: "start", first: [], second: [], third: [] },
  resolveFields: (data, { fields }) => ({
    ...fields,
    third: { ...fields.third, visible: data.props.layout === "thirds" },
  }),
  render: ({ layout, gap, align, placement, first: First, second: Second, third: Third }) => (
    <ColumnsView layout={layout} gap={gap} align={align} placement={placement}>
      {[
        <First key="first" className={COLUMN_STACK} />,
        <Second key="second" className={COLUMN_STACK} />,
        <Third key="third" className={COLUMN_STACK} />,
      ]}
    </ColumnsView>
  ),
};

export const editorConfig: Config<EditorBlocks> = {
  // The page around the blocks, as the shop draws it (#329): page column, home page bands, block frame.
  root: { render: CanvasFrame },
  components: {
    Hero: placed("Hero", heroEditor),
    RichText: placed("RichText", richTextEditor),
    MediaText: placed("MediaText", mediaTextEditor),
    ProductCarousel: placed("ProductCarousel", productCarouselEditor),
    ProductGrid: placed("ProductGrid", productGridEditor),
    CategoryTiles: placed("CategoryTiles", categoryTilesEditor),
    SpecTable: placed("SpecTable", specTableEditor),
    Banner: placed("Banner", bannerEditor),
    UspBar: placed("UspBar", uspBarEditor),
    Faq: placed("Faq", faqEditor),
    Video: placed("Video", videoEditor),
    Notice: placed("Notice", noticeEditor),
    LinkList: placed("LinkList", linkListEditor),
    Promo: placed("Promo", promoEditor),
    BrandStrip: placed("BrandStrip", brandStripEditor),
    Image: placed("Image", imageEditor),
    Columns: placed("Columns", columnsEditor),
  },
};
