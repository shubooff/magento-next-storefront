"use client";

import { useRef, useState } from "react";

import { CarouselFrame } from "@/blocks/ProductCarousel/frame";
import type { CarouselEnds, CarouselProps } from "@/blocks/ProductCarousel/frame";
import { LazyCarouselMeasure } from "@/blocks/ProductCarousel/lazy";
import { mediaMatches } from "@/lib/hooks/media";

/**
 * The carousel's cards and arrows: the frame is always this one (a client-side navigation never
 * swaps the list, so its scroll stays), and the arrows scroll it by a view (instantly under reduced
 * motion) once the measuring has found that it overflows.
 */
export function CarouselScroller(props: CarouselProps) {
  const list = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState<CarouselEnds>(null);
  const scroll = (direction: 1 | -1) => {
    const element = list.current;
    if (!element) return;
    element.scrollBy({
      left: direction * element.clientWidth,
      behavior: mediaMatches("reducedMotion") ? "auto" : "smooth",
    });
  };
  return (
    <>
      <CarouselFrame {...props} ends={ends} list={list} onScroll={scroll} />
      <LazyCarouselMeasure list={list} onChange={setEnds} />
    </>
  );
}
