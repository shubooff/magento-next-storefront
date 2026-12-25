import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";

import { cn } from "cn";

import { buttonVariants } from "@/components/ui/button-variants";

/** Whether the list is at its start or end; null while every card fits (or before it is measured). */
export type CarouselEnds = { readonly start: boolean; readonly end: boolean } | null;

export type CarouselProps = {
  label: string;
  previous: string;
  next: string;
  /** How wide a card is from md (`CAROUSEL_ROWS`, from the server). */
  className: string;
  children: ReactNode;
};

/**
 * The carousel's cards and its arrows (spec 07, section 6; spec 11, section 1.1): the design
 * system's card grid as one row that scrolls sideways natively, four cards to the view from md (or
 * the number the block chooses) and two on phones, each snapping to its start, and two buttons under it that scroll it by a view (where
 * the Home boards write their note on the carousel). It never moves by itself. The buttons are
 * invisible, keeping their place, while every card fits (no shift when they appear), and each is off
 * at its end.
 */
export function CarouselFrame({
  label,
  previous,
  next,
  className,
  children,
  ends = null,
  list,
  onScroll,
}: CarouselProps & {
  ends?: CarouselEnds;
  list?: Ref<HTMLUListElement>;
  /** Scrolls the list by a view; without it (the frame before its code loads) the arrows are off. */
  onScroll?: (direction: 1 | -1) => void;
}) {
  return (
    <>
      <ul
        ref={list}
        aria-label={label}
        data-slot="carousel-list"
        className={cn(
          "grid snap-x snap-mandatory auto-cols-[50%] grid-flow-col overflow-x-auto border-t border-l [scrollbar-width:none] *:min-w-0 *:snap-start",
          className,
        )}
      >
        {children}
      </ul>
      <div
        data-slot="carousel-controls"
        className={ends ? "flex justify-end gap-2" : "invisible flex justify-end gap-2"}
      >
        <button
          type="button"
          aria-label={previous}
          disabled={!ends || ends.start}
          className={buttonVariants({ variant: "outline", size: "icon-sm" })}
          onClick={() => onScroll?.(-1)}
        >
          <ChevronLeftIcon aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          aria-label={next}
          disabled={!ends || ends.end}
          className={buttonVariants({ variant: "outline", size: "icon-sm" })}
          onClick={() => onScroll?.(1)}
        >
          <ChevronRightIcon aria-hidden="true" className="size-4" />
        </button>
      </div>
    </>
  );
}
