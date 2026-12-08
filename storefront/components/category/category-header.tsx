import { FilterPanelPlaceholder } from "@/components/listing/filter-panel";
import { ListingToolbarPlaceholder } from "@/components/listing/listing-toolbar-placeholder";
import { ListingGridPlaceholder } from "@/components/listing/product-grid";
import { BreadcrumbTrail } from "@/components/ui/breadcrumb";
import { Placeholder } from "@/components/ui/placeholder";
import { LISTING_PAGE_SIZE } from "@/lib/catalog/listing";
import type { CategoryListing } from "@/lib/catalog/types";
import { SanitizedHtml } from "@/lib/html/sanitized-html";
import type { Translate } from "@/lib/i18n/messages";

/**
 * A category's breadcrumbs (from "Home", D-101), then its name and description (spec 03, section 1: category content),
 * as the Category boards draw them: the trail and the header are items of the page's column, 20 px
 * apart; the name is the page heading (32 px on phones, 44 px from `md`).
 */
export function CategoryHeader({ category, t }: { category: CategoryListing; t: Translate }) {
  return (
    <>
      <BreadcrumbTrail
        label={t("category.breadcrumb")}
        home={t("header.home")}
        crumbs={category.breadcrumbs.map((crumb) => ({
          key: crumb.uid,
          name: crumb.name,
          path: crumb.path,
        }))}
        current={category.name}
      />
      <header className="flex flex-col gap-2" data-slot="category-header">
        <h1 className="heading text-2xl wrap-label md:text-3xl">{category.name}</h1>
        <SanitizedHtml html={category.description} className="max-w-prose text-muted-foreground" />
      </header>
    </>
  );
}

/**
 * A category page never rendered, while its listing is read (D-123): the trail, the name, the
 * toolbar, the filter panel and a page of cards, each in its own place, names as placeholders.
 */
export function CategoryFramePlaceholder({ t }: { t: Translate }) {
  // One busy region around the whole frame; `contents`, so its parts stay items of the page's
  // column. No heading element: a heading of a placeholder alone reads as an empty heading.
  return (
    <div aria-busy="true" className="contents">
      <BreadcrumbTrail
        label={t("category.breadcrumb")}
        home={t("header.home")}
        crumbs={[]}
        current={<Placeholder chars={14} />}
      />
      <div className="flex flex-col gap-2">
        <div className="heading text-2xl md:text-3xl">
          <Placeholder chars={12} />
        </div>
      </div>
      <ListingToolbarPlaceholder
        t={t}
        sortClassName="flex basis-full justify-end md:ml-auto md:basis-auto"
      />
      <div className="grid items-start gap-8 lg:grid-cols-[16.5rem_minmax(0,1fr)]">
        <div className="hidden lg:block">
          <FilterPanelPlaceholder />
        </div>
        <div className="flex min-w-0 flex-col">
          <ListingGridPlaceholder count={LISTING_PAGE_SIZE} />
        </div>
      </div>
    </div>
  );
}
