import { ListingLink } from "@/components/listing/listing-link";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { buildListingUrl, withPage } from "@/lib/catalog/listing-url";
import type { ListingParams } from "@/lib/catalog/types";
import { formatNumber } from "@/lib/format/number";
import { pageWindow } from "@/lib/format/page-window";
import type { Translate } from "@/lib/i18n/messages";

/** The products a page shows, "25–46 of 46": counts as Magento gives them, no price involved. */
export function pageRange(
  page: number,
  pageSize: number,
  total: number,
): { from: number; to: number } | null {
  const from = (page - 1) * pageSize + 1;
  if (pageSize <= 0 || from > total) return null;
  return { from, to: Math.min(page * pageSize, total) };
}

/**
 * Real page links (spec 03, section 3.3), rendered by the page from its own parameters, so they
 * keep the current filters and sort in the server HTML. Nothing for a single page. On a page beyond
 * the last (#209) no page is current and "previous" leads to the last page. With `range`, the
 * products the page shows are written below the links ("1–24 of 46"), except beyond the last page.
 * The design system's Pagination (`components/ui/pagination.tsx`), each link the Link wrapper
 * (`ListingLink`): "Previous" and "Next" always there, disabled where they lead nowhere (the design
 * system's disabled state; the board draws page 1 of 2 without it).
 */
export function ListingPagination({
  path,
  params,
  lastPage,
  t,
  query,
  range,
}: {
  path: string;
  params: ListingParams;
  lastPage: number;
  t: Translate;
  query?: Readonly<Record<string, string>>;
  range?: { readonly total: number; readonly pageSize: number; readonly locale: string };
}) {
  if (lastPage <= 1) return null;
  const beyond = params.page > lastPage;
  const shown = range && !beyond ? pageRange(params.page, range.pageSize, range.total) : null;
  const current = Math.min(params.page, lastPage);
  const href = (page: number) => buildListingUrl(path, withPage(params, page), query);
  const previous = beyond ? lastPage : current > 1 ? current - 1 : null;
  const next = !beyond && current < lastPage ? current + 1 : null;
  const step = (page: number | null) =>
    page === null ? undefined : <ListingLink href={href(page)} scroll />;
  return (
    <div className="mt-1 flex flex-col items-center gap-2">
      <Pagination label={t("listing.pages")}>
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              render={step(previous)}
              rel="prev"
              text={t("listing.previous")}
              label={t("listing.previousLabel")}
            />
          </PaginationItem>
          {pageWindow(current, lastPage).map((page, index) =>
            page === null ? (
              <PaginationEllipsis key={`gap-${index}`}>{t("listing.pageGap")}</PaginationEllipsis>
            ) : (
              <PaginationItem key={page}>
                <PaginationLink
                  render={<ListingLink href={href(page)} scroll />}
                  current={!beyond && page === current}
                  aria-label={t("listing.pageLabel", { page: String(page) })}
                >
                  {page}
                </PaginationLink>
              </PaginationItem>
            ),
          )}
          <PaginationItem>
            <PaginationNext
              render={step(next)}
              rel="next"
              text={t("listing.next")}
              label={t("listing.nextLabel")}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
      {shown && range && (
        <p data-slot="listing-range" className="figure-xs text-muted-foreground">
          {t("listing.range", {
            from: formatNumber(shown.from, range.locale),
            to: formatNumber(shown.to, range.locale),
            total: formatNumber(range.total, range.locale),
          })}
        </p>
      )}
    </div>
  );
}
