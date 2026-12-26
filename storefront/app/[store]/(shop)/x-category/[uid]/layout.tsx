import type { Metadata } from "next";
import type { ReactNode } from "react";

import { CategoryBlock } from "@/components/category/category-block";
import { CategoryHeader } from "@/components/category/category-header";
import { CATEGORY_MAIN } from "@/components/category/layout";
import { FilterDrawer } from "@/components/listing/filter-drawer";
// Not rendered here: imported so that this layout's browser modules are the same set as the views'
// (the grid's placeholder holds it), and Turbopack builds the listing's controls into one chunk.
// Without it the category routes got their own copy of them, apart from search's: measured, a cold
// load of a category page, or of a page that fully prefetches one, downloaded about 6.3 KB more
// script (#553, D-193). `check:bundles` names the split; the pages' byte budgets catch its cost.
import "@/components/listing/filters-space";
import { ListingFilters } from "@/components/listing/listing-filters";
import { ListingCountAnnouncer, ListingStoreProvider } from "@/components/listing/listing-store";
import { SortControl } from "@/components/listing/sort-control";
import { JsonLd } from "@/components/seo/json-ld";
import { productsId, SkipToProducts } from "@/components/shell/skip-link";
import { orNotFound } from "@/components/shell/static-params";
import { CATEGORY_DEFAULT_SORT, defaultListingState } from "@/lib/catalog/listing";
import { categoryParam, categoryUid } from "@/lib/catalog/request";
import { getCategoryListing } from "@/lib/catalog/server";
import { getCategoryBlock } from "@/lib/cms/server";
import { env } from "@/lib/config/env";
import { translator } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo/metadata";
import { metadataOrNone, siteSeo } from "@/lib/seo/site";
import { breadcrumbJsonLd } from "@/lib/seo/structured-data";
import { storeChrome, storeFromRootParams } from "@/lib/store/root";

// The frame (trail, header, CMS block, toolbar) is written in place in the static shell, with no
// Suspense boundary around it: React writes a completed boundary over 500 bytes out of place, and
// shows it only after its batched reveal, never without JavaScript (#553, D-193). Reading `params`
// outside a boundary makes this a blocking route: a category not built in advance waits for its
// render on its first request instead of showing a fallback; the warm-up lists the menu's categories
// (every one after #553's follow-up). The refine view's HTML renders per request, and the segments its
// links prefetch per category: `params` awaited here must never be unknown in a prefetched segment
// (#660, D-219).
export const instant = false;

// The layout the default and refine views share (spec 02, section 4): the category header, the
// filter panel and the toolbar, from the cached default listing, so a filter change never remounts
// them. What the page rendered reaches them through the listing store.

/**
 * The title, description and social tags both views share (spec 03, section 6). The canonical URL
 * and `noindex` are each view's own: the default view is canonical to the category's path, and the
 * refine view decides from its parameters (spec 03, section 3.3).
 */
export async function generateMetadata({
  params,
}: LayoutProps<"/[store]/x-category/[uid]">): Promise<Metadata> {
  const uid = categoryUid((await params).uid);
  const store = await storeFromRootParams();
  return metadataOrNone(async () => {
    const [category, site] = await Promise.all([
      orNotFound(uid, () => getCategoryListing(store, uid)),
      siteSeo(store),
    ]);
    const { alternates: _canonical, ...shared } = pageMetadata(site, {
      title: category.metaTitle ?? category.name,
      description: category.summary,
      path: category.path,
    });
    return shared;
  });
}

async function CategoryFrame({
  params,
  count,
  children,
}: {
  params: LayoutProps<"/[store]/x-category/[uid]">["params"];
  count: ReactNode;
  children: ReactNode;
}) {
  const uid = categoryUid((await params).uid);
  const store = await storeFromRootParams();
  const [category, { locale, money }] = await Promise.all([
    orNotFound(uid, () => getCategoryListing(store, uid)),
    storeChrome(store),
  ]);
  const t = translator(locale);
  const products = productsId(categoryParam(uid));
  // With the category, so it arrives with the header; a failed read is no block (D-123).
  const block = category.cmsBlock ? await getCategoryBlock(store, category.cmsBlock) : null;
  return (
    <ListingStoreProvider initial={defaultListingState(category.listing)}>
      <JsonLd
        data={[
          breadcrumbJsonLd(env.storefrontOrigin, category.breadcrumbs, {
            name: category.name,
            path: category.path,
          }),
        ]}
      />
      {category.listing.products.length > 0 && <SkipToProducts target={products} t={t} />}
      <CategoryHeader category={category} t={t} />
      <CategoryBlock store={store} block={block} />
      {/* The toolbar (the boards' one row between hairlines): the drawer's button below lg, the
          count each view renders into the layout's `count` slot (#241), the sort control. */}
      <div
        data-slot="listing-toolbar"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y py-2"
      >
        <FilterDrawer path={category.path} className="lg:hidden">
          <ListingFilters
            store={store}
            money={money}
            path={category.path}
            variant="drawer"
            className="border-t-0"
          />
        </FilterDrawer>
        {count}
        <ListingCountAnnouncer />
        {/* Below md the sort control is a line of its own, as the phone boards draw it: a line
            that depends on the words' widths would wrap differently once the web font replaces
            its fallback, and move the grid after first paint (#267). */}
        <SortControl
          sorts={category.listing.sorts}
          defaultSort={CATEGORY_DEFAULT_SORT}
          path={category.path}
          className="flex basis-full justify-end md:ml-auto md:basis-auto"
        />
      </div>
      <div className="grid items-start gap-8 lg:grid-cols-[16.5rem_minmax(0,1fr)]">
        <aside aria-label={t("listing.filters")} className="hidden lg:block">
          <ListingFilters store={store} money={money} path={category.path} />
        </aside>
        <div id={products} tabIndex={-1} className="flex min-w-0 flex-col outline-none">
          {/* The cards' names are h3: without it they skip a level, or fall under the last facet. */}
          <h2 className="sr-only">{t("listing.products")}</h2>
          {children}
        </div>
      </div>
    </ListingStoreProvider>
  );
}

export default function CategoryLayout({
  params,
  count,
  children,
}: LayoutProps<"/[store]/x-category/[uid]">) {
  return (
    <main data-template="category" className={CATEGORY_MAIN}>
      <CategoryFrame params={params} count={count}>
        {children}
      </CategoryFrame>
    </main>
  );
}
