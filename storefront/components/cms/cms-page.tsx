import type { ReactNode } from "react";

import { CmsBody, cmsPageSource } from "@/components/cms/cms-body";
import { cn } from "cn";

import {
  PAGE_ARTICLE,
  PAGE_HEADER,
  PAGE_HEADING,
  PAGE_INSET,
  PAGE_LINE,
} from "@/components/cms/layout";
import { BreadcrumbTrail } from "@/components/ui/breadcrumb";
import type { PublishedCmsPage } from "@/lib/cms/types";
import type { Translate } from "@/lib/i18n/messages";
import type { StoreContext } from "@/lib/store/request";

/**
 * A CMS page (spec 04, section 2; the CmsPage boards, DS-11): the breadcrumb from "Home", then the
 * page's published tree under its heading, Magento's content heading with the meta description as its
 * line; without a content heading, a leading Hero's title is the `<h1>`, else the title for screen
 * readers only (D-108). Only a page with a published tree is shown (D-114). `empty` is what a tree
 * with no valid block shows (the draft preview's note); the shop shows nothing. `source` names the
 * tree in warnings (the draft preview's `draft:cms_p_<id>`); by default the page's own. Drawn in a
 * full-width `<main>` (`CMS_PAGE_WIDE`): the breadcrumb and the heading keep to the page column, and
 * the article is a full-width page (`data-bleed`), so each block sits by its own width (D-133).
 */
export function CmsPageView({
  page,
  store,
  t,
  empty,
  source = cmsPageSource(page),
}: {
  page: PublishedCmsPage;
  store: StoreContext;
  t: Translate;
  empty?: ReactNode;
  source?: string;
}) {
  const title = page.heading ?? page.title;
  return (
    <>
      <div className={PAGE_INSET}>
        <BreadcrumbTrail
          label={t("cms.breadcrumb")}
          home={t("header.home")}
          crumbs={[]}
          current={title}
        />
      </div>
      <article
        data-identifier={page.identifier}
        data-content="blocks"
        data-bleed=""
        className={PAGE_ARTICLE}
      >
        {page.heading ? (
          <header className={cn(PAGE_INSET, PAGE_HEADER)}>
            <h1 className={PAGE_HEADING}>{page.heading}</h1>
            {page.description ? <p className={PAGE_LINE}>{page.description}</p> : null}
          </header>
        ) : null}
        <CmsBody
          content={page.content}
          source={source}
          store={store}
          empty={empty}
          heading={page.heading ? undefined : page.title}
          page="page"
        />
      </article>
    </>
  );
}
