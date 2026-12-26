"use client";

import type { ReactNode } from "react";

import { useListingNavigation } from "@/components/listing/listing-store";
import { Link } from "@/components/ui/link";
import type { LinkProps } from "@/components/ui/link";
import type { ListingParams } from "@/lib/catalog/types";

/**
 * A filter, sort, chip or page link (spec 03, section 3.2): a real `<a href>`, so it works as a
 * full page load without the app's bundle. With it, the click runs in the listing's transition
 * (the grid dims instead of showing its skeleton). Only the App Shell is prefetched: the links
 * differ in their query string alone, and a full prefetch would be one Magento request each.
 */
export function ListingLink({
  href,
  params,
  scroll = false,
  prefetch = "shell",
  ...props
}: Omit<LinkProps, "href" | "prefetch" | "scroll" | "onNavigate"> & {
  href: string;
  /**
   * The parameters `href` holds: the filter panel and the sort control show them from the click on
   * (#778). A page link leaves them out, since it changes neither.
   */
  params?: ListingParams;
  /** Scroll to the top after the navigation (page links). */
  scroll?: boolean;
  /**
   * `shell` (default): the App Shell when the link enters the viewport. `hover`: nothing until it
   * is hovered, focused or touched, for links that appear all at once (the filter drawer's: opening
   * it would otherwise start a prefetch for each of its links in that same task, DS-7).
   */
  prefetch?: "shell" | "hover";
}) {
  const navigation = useListingNavigation();
  return (
    <Link
      {...props}
      href={href}
      prefetch={prefetch}
      scroll={scroll}
      onNavigate={(event) => {
        if (!navigation) return;
        event.preventDefault();
        navigation.navigate(href, { scroll, params });
      }}
    />
  );
}

/**
 * Dims what it wraps while a listing navigation is pending; the content stays where it is
 * (spec 03, section 3.2).
 */
export function ListingPending({ children }: { children: ReactNode }) {
  const pending = useListingNavigation()?.pending ?? false;
  return (
    <div
      data-slot="listing-results"
      data-pending={pending ? "" : undefined}
      aria-busy={pending || undefined}
      className="flex flex-col gap-5 transition-opacity data-pending:pointer-events-none data-pending:opacity-50"
    >
      {children}
    </div>
  );
}
