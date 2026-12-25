import type { PuckContext } from "@puckeditor/core";
import type { ReactNode } from "react";

import { editorMetadata, editorTranslate } from "@/blocks/shared/preview.editor";
import {
  BLOCK_FRAME,
  CMS_PAGE_MAIN,
  CMS_PAGE_WIDE,
  HOME_COLUMN,
  HOME_HEADING,
  HOME_MAIN,
  PAGE_ARTICLE,
  PAGE_HEADER,
  PAGE_HEADING,
  PAGE_INSET,
  PAGE_LINE,
} from "@/components/cms/layout";
import { BlockOnItsPage, PLACED_BLOCKS } from "@/components/editor/block-place";
import { SetInMagento } from "@/components/editor/set-in-magento";
import { AREA_BLOCKS, ShopArea } from "@/components/editor/shop-area";
import { BreadcrumbTrail } from "@/components/ui/breadcrumb";

// The page around the blocks on the editor canvas (#329; spec 04, section 6): the editor config's
// `root.render`, so a block sits where it will on the shop. A CMS page and the store's home page are
// full width, each block by its width (`data-bleed` on the root zone, D-108, D-133), a CMS page's
// breadcrumb and Magento's content heading, with the meta description under it, in the page column; a global slot's block in its
// place on the shop (`ShopArea`), another CMS block on the first category or
// product page that shows it (`BlockOnItsPage`), else in the full-page preview's neutral frame. The column's class names are the live pages' own (`components/cms/layout.ts`).
// What Magento sets (the breadcrumb, the heading and its line) is read-only here and marked so, without taking
// space: the blocks keep the live page's positions. `<Render>` (the revision preview) draws the
// same frame.

const ZONE = "default-zone";

export function CanvasFrame({ puck }: { children?: ReactNode; puck: PuckContext }) {
  const metadata = editorMetadata(puck);
  const frame = metadata.frame;
  // Puck's root drop zone with our attributes; `children` is the same zone without them.
  const Zone = puck.renderDropZone;

  if (frame.kind === "home") {
    return (
      <div data-frame="home" className={HOME_MAIN}>
        {frame.heading ? (
          <div className={HOME_COLUMN}>
            <SetInMagento>
              <h1 className={HOME_HEADING}>{frame.heading}</h1>
            </SetInMagento>
          </div>
        ) : null}
        <Zone zone={ZONE} data-bleed="" className={HOME_MAIN} />
      </div>
    );
  }

  if (frame.kind === "page") {
    const t = editorTranslate();
    return (
      <div data-frame="page" className={CMS_PAGE_WIDE}>
        <SetInMagento className={PAGE_INSET}>
          <BreadcrumbTrail
            label={t("cms.breadcrumb")}
            home={t("header.home")}
            crumbs={[]}
            current={frame.heading ?? frame.title}
          />
        </SetInMagento>
        <article className={PAGE_ARTICLE}>
          {frame.heading ? (
            <SetInMagento className={PAGE_INSET}>
              <header className={PAGE_HEADER}>
                <h1 className={PAGE_HEADING}>{frame.heading}</h1>
                {frame.description ? <p className={PAGE_LINE}>{frame.description}</p> : null}
              </header>
            </SetInMagento>
          ) : null}
          <Zone zone={ZONE} data-bleed="" className={PAGE_ARTICLE} />
        </article>
      </div>
    );
  }

  if (frame.kind === "area") {
    return (
      <ShopArea area={frame.area} t={editorTranslate()}>
        <Zone zone={ZONE} className={AREA_BLOCKS[frame.area]} />
      </ShopArea>
    );
  }

  if (frame.kind === "category" || frame.kind === "product") {
    return (
      <BlockOnItsPage place={frame}>
        <Zone zone={ZONE} className={PLACED_BLOCKS} />
      </BlockOnItsPage>
    );
  }

  return (
    <div data-frame="block" className={CMS_PAGE_MAIN}>
      <div className={BLOCK_FRAME}>
        <Zone zone={ZONE} />
      </div>
    </div>
  );
}
