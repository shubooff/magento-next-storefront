import type { Config, Fields, Slot } from "@puckeditor/core";
import { unstable_rethrow } from "next/navigation";
import type { ReactElement, ReactNode } from "react";

import type { BannerProps } from "@/blocks/Banner/schema";
import { BannerServer } from "@/blocks/Banner/server";
import type { BrandStripProps } from "@/blocks/BrandStrip/schema";
import { BrandStripServer } from "@/blocks/BrandStrip/server";
import type { CategoryTilesProps } from "@/blocks/CategoryTiles/schema";
import { CategoryTilesServer } from "@/blocks/CategoryTiles/server";
import type { ColumnsProps as ColumnsOptions } from "@/blocks/Columns/schema";
import { COLUMN_STACK, ColumnsView } from "@/blocks/Columns/view";
import type { FaqProps } from "@/blocks/Faq/schema";
import { FaqView } from "@/blocks/Faq/view";
import type { HeroProps } from "@/blocks/Hero/schema";
import { HeroServer } from "@/blocks/Hero/server";
import type { ImageBlockProps } from "@/blocks/Image/schema";
import { ImageServer } from "@/blocks/Image/server";
import type { LinkListProps } from "@/blocks/LinkList/schema";
import { LinkListServer } from "@/blocks/LinkList/server";
import type { MediaTextProps } from "@/blocks/MediaText/schema";
import { MediaTextServer } from "@/blocks/MediaText/server";
import type { NoticeProps } from "@/blocks/Notice/schema";
import { NoticeServer } from "@/blocks/Notice/server";
import type { ProductCarouselProps } from "@/blocks/ProductCarousel/schema";
import { ProductCarouselServer } from "@/blocks/ProductCarousel/server";
import type { ProductGridProps } from "@/blocks/ProductGrid/schema";
import { ProductGridServer } from "@/blocks/ProductGrid/server";
import type { PromoProps } from "@/blocks/Promo/schema";
import { PromoServer } from "@/blocks/Promo/server";
import type { RichTextProps } from "@/blocks/RichText/schema";
import { RichTextServer } from "@/blocks/RichText/server";
import type { SpecTableProps } from "@/blocks/SpecTable/schema";
import { SpecTableView } from "@/blocks/SpecTable/view";
import type { UspBarProps } from "@/blocks/UspBar/schema";
import { UspBarServer } from "@/blocks/UspBar/server";
import type { VideoProps } from "@/blocks/Video/schema";
import { VideoServer } from "@/blocks/Video/server";
import { headingOptions } from "@/blocks/shared/options";
import { pageKindOf, resolvePlacement } from "@/blocks/shared/placement";
import type { BlockPlacement } from "@/blocks/shared/placement";
import { BlockBoundary, BlockError } from "@/components/cms/block-boundary";
import { isTransientMagentoError } from "@/lib/magento/magento";

// The live site's Puck config (spec 04, section 4.1), for `<Render>` from `@puckeditor/core/rsc` in
// `lib/cms/render.tsx`. Renders only: no fields but slot fields (Render needs them to turn slot data
// into components), no rich-text fields, nothing of the editor. Blocks that need Magento data, or the
// store's language, render their `server.tsx` here and take the store from `puck.metadata`.

/** The page's heading, when this block is to carry it (a leading Hero, D-108). */
function pageHeading(props: object): string | undefined {
  const { id, puck } = props as { id?: string; puck?: { metadata?: unknown } };
  const page = (puck?.metadata ?? {}) as { headingBlock?: string; heading?: string };
  return id && id === page.headingBlock ? page.heading : undefined;
}

/** Outside Next.js's own control flow, an error a block threw on the server: logged, and the block left empty. */
function failed(error: unknown, props: object): ReactElement {
  unstable_rethrow(error);
  const { id } = props as { id?: string };
  console.error(
    isTransientMagentoError(error)
      ? "CMS block: a Magento read failed; it renders nothing"
      : "CMS block: render failed; it renders nothing",
    { block: id, error },
  );
  return <BlockError heading={pageHeading(props)} />;
}

/** An async block's content, or its error marker when the block's render failed. */
async function Settled({ content, props }: { content: Promise<ReactNode>; props: object }) {
  try {
    return await content;
  } catch (error) {
    return failed(error, props);
  }
}

/** The block's width and space as drawn on the page `CmsContent` names (D-133). */
function placementOf(type: string, props: object): BlockPlacement {
  const { puck } = props as { puck?: { metadata?: unknown } };
  return resolvePlacement(type, props, pageKindOf(puck?.metadata));
}

/**
 * One block, so a throwing block cannot take the page down (spec 04 section 4.2 step 3, rule 21).
 * No Suspense boundary: React writes a finished boundary of any size after the footer and reveals it
 * late, which moves the page (#334, D-112). Error boundaries do not run while the server renders, so
 * the block's own render is called here and an error it throws, synchronously or from an async
 * block's reads, renders the block empty in the prerender too; the reads only blocks make keep a
 * Magento failure briefly (`settleBriefly`), so the page is rendered again a minute later. The
 * `catchError` boundary takes over in the browser. The block gets its `placement` (its width and
 * space on the page, D-133) beside its props.
 */
export function guarded<P extends object>(
  type: string,
  Block: (props: P & { placement: BlockPlacement }) => ReactNode | Promise<ReactNode>,
): (props: P) => ReactElement {
  // A client component (a reference on the server) cannot be called here; it renders as an element.
  if ((Block as { $$typeof?: symbol }).$$typeof === Symbol.for("react.client.reference")) {
    const Client = Block as (props: P & { placement: BlockPlacement }) => ReactNode;
    return function GuardedClient(props: P) {
      return (
        <BlockBoundary heading={pageHeading(props)}>
          <Client {...props} placement={placementOf(type, props)} />
        </BlockBoundary>
      );
    };
  }
  function Guarded(props: P) {
    let rendered: ReactNode | Promise<ReactNode>;
    try {
      // oxlint-disable-next-line react/capitalized-calls -- called as a function so a synchronous throw is caught here
      rendered = Block({ ...props, placement: placementOf(type, props) });
    } catch (error) {
      rendered = failed(error, props);
    }
    return (
      <BlockBoundary heading={pageHeading(props)}>
        {rendered instanceof Promise ? <Settled content={rendered} props={props} /> : rendered}
      </BlockBoundary>
    );
  }
  Guarded.displayName = `Guarded(${Block.name})`;
  return Guarded;
}

type Stored<P> = Omit<P, "id">;

type ServerBlocks = {
  Hero: Stored<HeroProps>;
  RichText: Stored<RichTextProps>;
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
  Columns: ColumnsProps;
};

type ColumnsProps = Omit<ColumnsOptions, "id"> & { first: Slot; second: Slot; third: Slot };

// Only the slot fields: `<Render>` needs them to render a slot's blocks; the layout is a plain prop.
const COLUMN_FIELDS = {
  first: { type: "slot" },
  second: { type: "slot" },
  third: { type: "slot" },
} as const satisfies Partial<Fields<ColumnsProps>>;

/** The static views with their heading options read from the stored props (#331, D-137). */
function SpecTableBlock(props: ServerBlocks["SpecTable"] & { placement?: BlockPlacement }) {
  return <SpecTableView {...props} headingStyle={headingOptions(props)} />;
}

function FaqBlock(props: ServerBlocks["Faq"] & { placement?: BlockPlacement }) {
  return <FaqView {...props} headingStyle={headingOptions(props)} />;
}

export const serverConfig: Config<ServerBlocks> = {
  components: {
    Hero: { render: guarded("Hero", HeroServer) },
    RichText: { render: guarded("RichText", RichTextServer) },
    MediaText: { render: guarded("MediaText", MediaTextServer) },
    ProductCarousel: { render: guarded("ProductCarousel", ProductCarouselServer) },
    ProductGrid: { render: guarded("ProductGrid", ProductGridServer) },
    CategoryTiles: { render: guarded("CategoryTiles", CategoryTilesServer) },
    SpecTable: { render: guarded("SpecTable", SpecTableBlock) },
    Banner: { render: guarded("Banner", BannerServer) },
    UspBar: { render: guarded("UspBar", UspBarServer) },
    Faq: { render: guarded("Faq", FaqBlock) },
    Video: { render: guarded("Video", VideoServer) },
    Notice: { render: guarded("Notice", NoticeServer) },
    LinkList: { render: guarded("LinkList", LinkListServer) },
    Promo: { render: guarded("Promo", PromoServer) },
    BrandStrip: { render: guarded("BrandStrip", BrandStripServer) },
    Image: { render: guarded("Image", ImageServer) },
    Columns: {
      fields: COLUMN_FIELDS as Fields<ColumnsProps>,
      render: guarded(
        "Columns",
        ({ layout, gap, align, placement, first: First, second: Second, third: Third }) => (
          <ColumnsView layout={layout} gap={gap} align={align} placement={placement}>
            {[
              <First key="first" className={COLUMN_STACK} />,
              <Second key="second" className={COLUMN_STACK} />,
              <Third key="third" className={COLUMN_STACK} />,
            ]}
          </ColumnsView>
        ),
      ),
    },
  },
};
