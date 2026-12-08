import { SearchIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { ListingParams } from "@/lib/catalog/types";
import type { MessageKey } from "@/lib/i18n/messages";

/**
 * The empty state of a listing or a search (the canvas's "no products match" and "no results"
 * boards): a card with an icon, the reason as a heading, an optional hint and the ways on.
 * `data-slot="listing-empty"` sits on the heading, whose text is the reason alone.
 */
export function ListingEmpty({
  title,
  body,
  slot = "listing-empty",
  children,
}: {
  title: string;
  body?: string;
  slot?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-4 border bg-card px-6 py-8 text-card-foreground">
      <SearchIcon aria-hidden="true" className="size-6" />
      <h2 data-slot={slot} className="heading text-lg wrap-label">
        {title}
      </h2>
      {body && <p className="text-sm text-muted-foreground">{body}</p>}
      {children}
    </div>
  );
}

/**
 * Why a listing shows no products: a page past the last while Magento still counts products
 * (D-082), filters that match nothing, or an empty category.
 */
export function emptyMessage(params: ListingParams, totalCount: number): MessageKey {
  if (totalCount > 0 || params.page > 1) return "listing.pageEmpty";
  if (Object.keys(params.filters).length > 0) return "listing.noResults";
  return "category.empty";
}
