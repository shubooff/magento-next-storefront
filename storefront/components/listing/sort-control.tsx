"use client";

import { useRef } from "react";

import { ListingLink } from "@/components/listing/listing-link";
import { useListingState } from "@/components/listing/listing-store";
import { useTranslator } from "@/components/shell/locale-provider";
import { Disclosure, DisclosureIcon, DisclosureTrigger } from "@/components/ui/disclosure";
import { buildListingUrl, PRICE_CODE, withSort } from "@/lib/catalog/listing-url";
import type { ListingSort, SortOption } from "@/lib/catalog/types";
import type { ClientTranslate } from "@/lib/i18n/translate";

type SortChoice = {
  readonly key: string;
  readonly label: string;
  readonly sort: ListingSort | null;
};

/**
 * The listing's sorts: its default once, every other field ascending and descending. Without a
 * default field, a "default" choice comes first, so the unsorted listing can be named and chosen.
 */
function sortChoices(
  sorts: readonly SortOption[],
  defaultSort: string | null,
  t: ClientTranslate,
  defaultLabel: string,
): SortChoice[] {
  const unsorted: SortChoice[] =
    defaultSort !== null && sorts.some((option) => option.value === defaultSort)
      ? []
      : [{ key: "default", label: defaultLabel, sort: null }];
  return unsorted.concat(
    sorts.flatMap((option): SortChoice[] => {
      if (option.value === defaultSort) {
        return [{ key: option.value, label: defaultLabel, sort: null }];
      }
      const price = option.value === PRICE_CODE;
      return [
        {
          key: `${option.value}-asc`,
          label: price
            ? t("listing.sortPriceAsc")
            : t("listing.sortAscending", { field: option.label }),
          sort: { field: option.value, direction: "ASC" },
        },
        {
          key: `${option.value}-desc`,
          label: price
            ? t("listing.sortPriceDesc")
            : t("listing.sortDescending", { field: option.label }),
          sort: { field: option.value, direction: "DESC" },
        },
      ];
    }),
  );
}

function sameSort(a: ListingSort | null, b: ListingSort | null): boolean {
  return a?.field === b?.field && a?.direction === b?.direction;
}

/**
 * The sort control (spec 03, sections 3.2 and 3.4): a disclosure of sort links, so it opens and
 * works without the app's bundle (`<details>` needs no script). Without the bundle its links start
 * from the default state, like the filter panel's.
 */
export function SortControl({
  sorts,
  defaultSort,
  path,
  query,
  relevance = false,
  className,
}: {
  /** What Magento offers for the listing (its `sort_fields`). */
  sorts: readonly SortOption[];
  defaultSort: string | null;
  /** A search: its order without a sort is relevance, named so (the canvas's search boards). */
  relevance?: boolean;
  path: string;
  query?: Readonly<Record<string, string>>;
  /** Classes of the control's place in the toolbar (a box around it, absent with it). */
  className?: string;
}) {
  const { params } = useListingState();
  const t = useTranslator();
  const details = useRef<HTMLDetailsElement>(null);
  const choices = sortChoices(
    sorts,
    defaultSort,
    t,
    t(relevance ? "listing.sortRelevance" : "listing.sortDefault"),
  );
  if (choices.length < 2) return null;
  const current = choices.find((choice) => sameSort(choice.sort, params.sort)) ?? choices[0];
  return (
    <div className={className}>
      <Disclosure ref={details} data-slot="sort-control" closed="hidden" className="relative">
        <DisclosureTrigger look="button">
          <span className="wrap-label">
            {t("listing.sortCurrent", { sort: current?.label ?? "" })}
          </span>
          <DisclosureIcon />
        </DisclosureTrigger>
        <ul
          aria-label={t("listing.sortBy")}
          className="absolute right-0 z-20 mt-1 flex w-max max-w-72 flex-col rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          {choices.map((choice) => {
            const selected = choice === current;
            const sorted = withSort(params, choice.sort);
            return (
              <li key={choice.key}>
                <ListingLink
                  href={buildListingUrl(path, sorted, query)}
                  params={sorted}
                  aria-current={selected ? "true" : undefined}
                  data-slot="sort-option"
                  className="flex min-h-9 items-center rounded-sm px-2 wrap-label transition-colors outline-none hover:bg-accent focus-visible:focus-ring aria-[current]:font-medium"
                  onClick={() => details.current?.removeAttribute("open")}
                >
                  {choice.label}
                </ListingLink>
              </li>
            );
          })}
        </ul>
      </Disclosure>
    </div>
  );
}
