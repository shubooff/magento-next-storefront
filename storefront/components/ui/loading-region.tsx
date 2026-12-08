import { cn } from "cn";

import { Spinner } from "@/components/ui/spinner";

/**
 * The general loader (D-113, spec 07 section 4.1), for content whose shape nobody knows before
 * Magento answers (search results, the first refine view, the cart on a full page load, the rails,
 * the whole page of a URL never rendered): a region of the reserved height the caller gives
 * (`className`, a `min-h-*`), with the still muted fill from the first paint and a labelled Spinner
 * that appears after 300 ms near the region's top (a tall region would put its centre below the
 * fold), so a fast answer never flashes it. The Spinner's `role="status"` is the region's one
 * announcement. The region carries no `aria-busy`, and must not sit inside an element that does:
 * screen readers may hold back what changes in a busy element, and the region is replaced rather
 * than un-busied, so the status would never be read. Nothing in it moves under reduced motion.
 */
function LoadingRegion({
  label,
  className,
}: {
  /** What is loading, read once to assistive technology ("Loading results"). */
  label: string;
  className?: string;
}) {
  return (
    <div
      data-slot="loading-region"
      className={cn("flex items-start justify-center bg-muted py-12", className)}
    >
      <span className="flex animate-loader-appear">
        <Spinner label={label} className="size-5 text-muted-foreground" />
      </span>
    </div>
  );
}

export { LoadingRegion };
