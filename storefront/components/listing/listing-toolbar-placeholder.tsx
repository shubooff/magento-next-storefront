import { ChevronDownIcon, SlidersHorizontalIcon } from "lucide-react";

import { cn } from "cn";

import { ListingTotalPlaceholder } from "@/components/listing/listing-total";
import { buttonVariants } from "@/components/ui/button-variants";
import { Placeholder } from "@/components/ui/placeholder";
import type { Translate } from "@/lib/i18n/messages";

/**
 * A listing's toolbar while its listing is read (D-123): the filter drawer's button below `lg`,
 * the count's placeholder and the sort control's place, in the toolbar's own row between hairlines.
 */
export function ListingToolbarPlaceholder({
  t,
  sortClassName,
}: {
  t: Translate;
  /** The sort control's wrapper classes, as the toolbar it stands for gives them. */
  sortClassName: string;
}) {
  return (
    <div
      aria-busy="true"
      data-slot="listing-toolbar"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y py-2"
    >
      <span
        aria-hidden="true"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "lg:hidden")}
      >
        <SlidersHorizontalIcon className="size-4" />
        {t("listing.showFilters")}
      </span>
      <ListingTotalPlaceholder />
      <div className={sortClassName}>
        <span aria-hidden="true" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <Placeholder chars={18} />
          <ChevronDownIcon className="size-4" />
        </span>
      </div>
    </div>
  );
}
