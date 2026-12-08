import { useEffect } from "react";
import type { RefObject } from "react";

import type { CarouselEnds } from "@/blocks/ProductCarousel/frame";

/** Whether two measurements say the same: the frame renders again only when they differ. */
export function sameEnds(a: CarouselEnds, b: CarouselEnds): boolean {
  return a === b || (a !== null && b !== null && a.start === b.start && a.end === b.end);
}

/**
 * The carousel's measuring: whether the list overflows, and whether it is at its start or end, kept
 * current on resize and scroll. `onChange` is called with the first measurement and then only when
 * it changes, not on every scroll event, so the carousel renders again only when an arrow turns on
 * or off (#346). Loaded on its own (`lazy.tsx`, #277), so a route without a carousel loads none of
 * it; the list it measures is never replaced, so its scroll stays.
 */
export function CarouselMeasure({
  list,
  onChange,
}: {
  list: RefObject<HTMLUListElement | null>;
  onChange: (ends: CarouselEnds) => void;
}) {
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    let last: CarouselEnds | undefined;
    const measure = () => {
      const room = element.scrollWidth - element.clientWidth;
      const ends =
        room <= 1 ? null : { start: element.scrollLeft <= 1, end: element.scrollLeft >= room - 1 };
      if (last !== undefined && sameEnds(last, ends)) return;
      last = ends;
      onChange(ends);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, [list, onChange]);
  return null;
}
