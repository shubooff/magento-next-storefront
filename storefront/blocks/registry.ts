import type { z } from "zod";

import { bannerSchema } from "@/blocks/Banner/schema";
import { brandStripSchema } from "@/blocks/BrandStrip/schema";
import { categoryTilesSchema } from "@/blocks/CategoryTiles/schema";
import { COLUMN_SLOTS, columnsSchema } from "@/blocks/Columns/schema";
import { faqSchema } from "@/blocks/Faq/schema";
import { heroSchema } from "@/blocks/Hero/schema";
import { imageBlockSchema } from "@/blocks/Image/schema";
import { linkListSchema } from "@/blocks/LinkList/schema";
import { mediaTextSchema } from "@/blocks/MediaText/schema";
import { noticeSchema } from "@/blocks/Notice/schema";
import { productCarouselSchema } from "@/blocks/ProductCarousel/schema";
import { productGridSchema } from "@/blocks/ProductGrid/schema";
import { promoSchema } from "@/blocks/Promo/schema";
import { richTextSchema } from "@/blocks/RichText/schema";
import { specTableSchema } from "@/blocks/SpecTable/schema";
import { uspBarSchema } from "@/blocks/UspBar/schema";
import { placementShape } from "@/blocks/shared/placement";
import { videoSchema } from "@/blocks/Video/schema";

/**
 * Every block type the code knows (spec 04, section 4.1), with the Zod schema of its stored props. A
 * block with slot fields names them in `slots`: its schema describes the other props, and each slot
 * holds blocks that are validated in turn. The two Puck configs are built from the same blocks.
 * Every block also has its width and space on a page (`placementShape`, D-133), each defaulting to
 * the page's default, so a tree saved before them validates and renders as it did.
 */
export type BlockDefinition = {
  readonly schema: z.ZodType;
  readonly slots?: readonly string[];
};

export const BLOCKS: Readonly<Record<string, BlockDefinition>> = {
  Hero: { schema: heroSchema.extend(placementShape("Hero")) },
  RichText: { schema: richTextSchema.extend(placementShape("RichText")) },
  MediaText: { schema: mediaTextSchema.extend(placementShape("MediaText")) },
  ProductCarousel: { schema: productCarouselSchema.extend(placementShape("ProductCarousel")) },
  ProductGrid: { schema: productGridSchema.extend(placementShape("ProductGrid")) },
  CategoryTiles: { schema: categoryTilesSchema.extend(placementShape("CategoryTiles")) },
  SpecTable: { schema: specTableSchema.extend(placementShape("SpecTable")) },
  Banner: { schema: bannerSchema.extend(placementShape("Banner")) },
  UspBar: { schema: uspBarSchema.extend(placementShape("UspBar")) },
  Faq: { schema: faqSchema.extend(placementShape("Faq")) },
  Video: { schema: videoSchema.extend(placementShape("Video")) },
  Notice: { schema: noticeSchema.extend(placementShape("Notice")) },
  LinkList: { schema: linkListSchema.extend(placementShape("LinkList")) },
  Promo: { schema: promoSchema.extend(placementShape("Promo")) },
  BrandStrip: { schema: brandStripSchema.extend(placementShape("BrandStrip")) },
  Image: { schema: imageBlockSchema.extend(placementShape("Image")) },
  Columns: { schema: columnsSchema.extend(placementShape("Columns")), slots: COLUMN_SLOTS },
};
