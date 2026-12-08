import type { ReactNode } from "react";

import { CmsBody, cmsPageSource } from "@/components/cms/cms-body";
import { HOME_COLUMN, HOME_HEADING } from "@/components/cms/layout";
import { getCmsPage } from "@/lib/cms/server";
import type { PublishedContent } from "@/lib/cms/types";
import { translator } from "@/lib/i18n/messages";
import { isNotFoundError } from "@/lib/magento/not-found";
import type { StoreContext } from "@/lib/store/request";
import { getStoreConfig } from "@/lib/store/server";

/**
 * The home page's content (spec 04, section 2): the CMS page Magento names as the store's home page
 * (`storeConfig.cms_home_page`), its published block tree (D-114: a page without one shows the empty
 * home page's note). The blocks span the window,
 * each with its content in the page column (the Home boards, DS-11). The page's `<h1>` is its content
 * heading; without one, a leading Hero's title (D-108), else the shop's name for screen readers
 * only. Its first block leads the page: a Hero's image is the one preloaded image (the LCP).
 */
export async function HomeContent({ store }: { store: StoreContext }) {
  const config = await getStoreConfig(store);
  const t = translator(config.locale);
  const page = config.homePage
    ? await getCmsPage(store, config.homePage).catch((error: unknown) => {
        if (isNotFoundError(error)) return null;
        throw error;
      })
    : null;
  if (!page?.content) {
    return (
      <div className={HOME_COLUMN}>
        <h1 className={HOME_HEADING}>{page?.title ?? config.name ?? t("header.home")}</h1>
        <p className="text-muted-foreground">{t("home.empty")}</p>
      </div>
    );
  }
  const source = cmsPageSource(page);
  const title = page.heading ?? config.name ?? page.title;
  return (
    <HomeBlocks
      content={page.content}
      heading={page.heading}
      title={title}
      source={source}
      store={store}
    />
  );
}

/**
 * The home page's block tree under its content heading, in a `<main data-bleed>`: the live page's and
 * the draft preview's (#329). `title` is the `<h1>` for screen readers when the page has no heading
 * and no leading Hero; `empty` is what a tree with no valid block shows (the preview's note).
 */
export function HomeBlocks({
  content,
  heading,
  title,
  source,
  store,
  empty,
}: {
  content: PublishedContent;
  heading: string | null;
  title: string;
  source: string;
  store: StoreContext;
  empty?: ReactNode;
}) {
  return (
    <>
      {heading ? (
        <div className={HOME_COLUMN}>
          <h1 className={HOME_HEADING}>{heading}</h1>
        </div>
      ) : null}
      <CmsBody
        content={content}
        source={source}
        store={store}
        empty={empty}
        heading={heading ? undefined : title}
        page="home"
      />
    </>
  );
}
