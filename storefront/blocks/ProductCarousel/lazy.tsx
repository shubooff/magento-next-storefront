import dynamic from "next/dynamic";

// The measuring is its own chunk (#277): the server Puck config reaches every block, so every route
// that renders CMS content would otherwise load it whether or not a carousel is on it. It renders
// nothing, so it loads after hydration (`ssr: false`); the arrows stay invisible until it has
// measured, as they did before hydration.
export const LazyCarouselMeasure = dynamic(
  () => import("@/blocks/ProductCarousel/measure").then((module) => module.CarouselMeasure),
  { ssr: false },
);
