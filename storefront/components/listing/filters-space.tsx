"use client";

import { useSearchParams } from "next/navigation";
import { use } from "react";

import { ActiveFiltersSpace } from "@/components/listing/active-filters-space";
import { useListingShown } from "@/components/listing/listing-store";
import { hasFilterParams } from "@/lib/catalog/listing-url";

/**
 * The active filters' row kept free in the refine view's placeholder when the URL asks for a filter,
 * and nothing otherwise (#577, D-188). The refine view's prefetched segments are rendered once per
 * category, for every query string (D-219), so they cannot tell; this reads the URL where it is
 * rendered: in the browser on a navigation, and on the server at request time on a full load (the
 * route reads request data, so its `Suspense` is not left to the browser). `kept`: the listing's own parameters, which are no filters (the search's
 * `q`, #592).
 */
export function FiltersSpace({ kept }: { kept?: readonly string[] }) {
  return hasFilterParams(useSearchParams(), kept) ? <ActiveFiltersSpace /> : null;
}

/**
 * Renders nothing, and keeps the page's HTML out of a shell built before the URL is known: it reads
 * the URL with no `Suspense` around it, so the server renders the HTML for each request, with the
 * query string at hand. In the browser it holds nothing back. See the category's refine page (#660).
 */
export function RequestUrl() {
  useSearchParams();
  return null;
}

const NEVER = new Promise<never>(() => {});

/**
 * Inside a grid's placeholder: renders nothing on a full load and in a listing opened from another
 * page, and keeps the placeholder off the screen while this listing shows its products. The default and the
 * refine view are two routes, so the first filter mounts a new boundary, and React shows a new
 * boundary's fallback even in a transition; a fallback that waits itself makes the transition keep
 * the products, dimmed, until the next ones have come (#778, D-251). In this file so that the
 * listing's client modules stay the same set (D-193, `check:bundles`).
 */
export function KeepShownListing() {
  if (useListingShown()) use(NEVER);
  return null;
}
