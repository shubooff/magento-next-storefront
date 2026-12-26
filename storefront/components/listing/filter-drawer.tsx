"use client";

import { SlidersHorizontalIcon } from "lucide-react";
import { startTransition, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { ListingLink } from "@/components/listing/listing-link";
import { useListingNavigation, useListingState } from "@/components/listing/listing-store";
import { useLocale, useTranslator } from "@/components/shell/locale-provider";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  Sheet,
  SheetCloseButton,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { buildListingUrl, clearFilters } from "@/lib/catalog/listing-url";
import { formatNumber, pluralCategory } from "@/lib/format/number";
import { mediaMatches } from "@/lib/hooks/media";

/**
 * The filter panel below `lg`: a button in the listing's toolbar opens it in a drawer, which stays
 * open while filters are chosen, each applying as it is tapped (the grid behind it dims while it
 * loads). Its header holds the title and the close button; its footer "Clear all" and "Show N
 * products", whose N is Magento's count for the listing the page rendered (the listing store) and
 * which closes the drawer. As the "Filters · mobile" board draws it, with the design system's
 * buttons.
 *
 * Its content is not in the server HTML, which holds the links once, in the desktop panel. It is
 * rendered right after hydration, in a transition (so in slices, never one long task), and stays
 * mounted while the drawer is closed: opening it then only shows what is already
 * there (spec 11 section 1.1, the filter drawer's approved alternative; DS-7, #249, D-100). Before
 * that, and from `lg`, where the button is hidden, the first open renders it.
 */
export function FilterDrawer({
  path,
  query,
  className,
  children,
}: {
  path: string;
  query?: Readonly<Record<string, string>>;
  className?: string;
  /**
   * The panel (`ListingFilters` with `variant="drawer"`), rendered by the server. The button does
   * not wait for it, so the button is in the static shell where the toolbar first paints (#267).
   */
  children: ReactNode;
}) {
  const { facets, params, totalCount } = useListingState();
  const pending = useListingNavigation()?.pending ?? false;
  const [open, setOpen] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const t = useTranslator();
  const locale = useLocale();
  useEffect(() => {
    // From `lg` the drawer's button is hidden and the panel is the page's own column.
    if (mediaMatches("desktop")) return;
    // Right after hydration, in a transition: React renders it in slices that yield to input, so
    // it makes no long task, and it is ready before the shopper can open the drawer. (An idle
    // callback was too late on a slow phone: the first open then rendered the panel itself, a
    // 55 ms task in two of three lab runs.)
    startTransition(() => setPrepared(true));
  }, []);
  if (facets.length === 0) return null;
  const active = Object.values(params.filters).reduce((sum, values) => sum + values.length, 0);
  const count = formatNumber(totalCount, locale);
  const cleared = clearFilters(params);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="outline" size="sm" className={className} />}
        data-slot="filter-drawer-trigger"
      >
        <SlidersHorizontalIcon aria-hidden="true" className="size-4" />
        {active > 0
          ? t("listing.showFiltersCount", { count: formatNumber(active, locale) })
          : t("listing.showFilters")}
      </SheetTrigger>
      <SheetContent
        side="left"
        keepMounted={prepared}
        className="w-[92%] max-w-90 gap-0 data-[side=left]:w-[92%] data-[side=left]:max-w-90 data-[side=left]:border-r-0 data-[side=left]:sm:max-w-90"
        data-slot="filter-drawer"
      >
        <SheetHeader className="flex-row items-center justify-between gap-2 border-b px-4 py-3">
          <SheetTitle className="text-lg">{t("listing.filters")}</SheetTitle>
          <SheetCloseButton label={t("listing.closeFilters")} />
        </SheetHeader>
        {/* The same element on every render (a prop), so opening and closing the drawer never
            renders the panel again; it renders when the listing store changes. */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4">{children}</div>
        {/* The buttons never shrink: in a narrow window (#783) the second takes its own row. */}
        <SheetFooter className="mt-0 flex-row flex-wrap gap-2 border-t px-4 py-3">
          {active > 0 ? (
            <ListingLink
              href={buildListingUrl(path, cleared, query)}
              params={cleared}
              data-slot="filter-drawer-clear"
              className={buttonVariants({ variant: "outline" })}
            >
              {t("listing.clearFilters")}
            </ListingLink>
          ) : (
            <Button variant="outline" disabled data-slot="filter-drawer-clear">
              {t("listing.clearFilters")}
            </Button>
          )}
          <Button
            variant="secondary"
            className="data-pending:opacity-60"
            data-slot="filter-drawer-show"
            data-pending={pending ? "" : undefined}
            aria-busy={pending || undefined}
            onClick={() => setOpen(false)}
          >
            {pluralCategory(totalCount, t("catalogue.language")) === "one"
              ? t("listing.showResultsOne", { count })
              : t("listing.showResultsOther", { count })}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
