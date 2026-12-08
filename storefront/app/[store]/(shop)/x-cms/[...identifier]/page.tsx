import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  orNotFound,
  PLACEHOLDER_PARAM,
  type StoreStaticParams,
  warmUpParams,
} from "@/components/shell/static-params";
import { CMS_PAGE_WIDE } from "@/components/cms/layout";
import { CmsPageView } from "@/components/cms/cms-page";
import { getCmsPage } from "@/lib/cms/server";
import type { PublishedCmsPage } from "@/lib/cms/types";
import { translator } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo/metadata";
import { metadataOrNone, siteSeo } from "@/lib/seo/site";
import type { StoreContext } from "@/lib/store/request";
import { storeFromRootParams } from "@/lib/store/root";
import { getStoreConfig } from "@/lib/store/server";
import { warmUpCmsIdentifiers } from "@/lib/warm-up/lists";

// Fully static (D-112): every CMS page is prerendered whole, its content written in place before the
// footer (no Suspense boundary, #334), and a page published after the deploy is rendered once, on
// its first request, while that request waits, never as a fallback with a placeholder.
export const ensureStatic = "navigation";

// The warm-up: every CMS page but the home page (spec 01, section 6).
export async function generateStaticParams(parent: StoreStaticParams) {
  const pages = await warmUpParams("cms", parent, warmUpCmsIdentifiers, [PLACEHOLDER_PARAM]);
  return pages.map((identifier) => ({ identifier }));
}

type CmsProps = PageProps<"/[store]/x-cms/[...identifier]">;

/**
 * The page with its published tree; a page without one (HTML only, or never published) answers 404
 * like an unknown URL: the shop shows CMS content only from its published tree (D-114). `notFound()`,
 * not a `NotFoundError`: that one's digest is random, which a prerender outside a cache refuses.
 */
async function publishedPage(store: StoreContext, identifier: string): Promise<PublishedCmsPage> {
  const page = await getCmsPage(store, identifier);
  if (!page.content) notFound();
  return { ...page, content: page.content };
}

/** The page's title and meta description from Magento (spec 03, section 6). */
export async function generateMetadata({ params }: CmsProps): Promise<Metadata> {
  const identifier = (await params).identifier.map(decodeURIComponent).join("/");
  const store = await storeFromRootParams();
  return metadataOrNone(async () => {
    const [page, site] = await Promise.all([
      orNotFound(identifier, () => publishedPage(store, identifier)),
      siteSeo(store),
    ]);
    return pageMetadata(site, {
      title: page.metaTitle ?? page.title,
      description: page.description ?? "",
      path: `/${page.identifier}`,
    });
  });
}

async function Cms({ params }: Pick<PageProps<"/[store]/x-cms/[...identifier]">, "params">) {
  const identifier = (await params).identifier.map(decodeURIComponent).join("/");
  const store = await storeFromRootParams();
  const [page, config] = await Promise.all([
    orNotFound(identifier, () => publishedPage(store, identifier)),
    getStoreConfig(store),
  ]);
  return <CmsPageView page={page} store={store} t={translator(config.locale)} />;
}

export default function CmsPage({ params }: PageProps<"/[store]/x-cms/[...identifier]">) {
  return (
    <main data-template="cms" className={CMS_PAGE_WIDE}>
      <Cms params={params} />
    </main>
  );
}
