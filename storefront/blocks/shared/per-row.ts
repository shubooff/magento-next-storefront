import { z } from "zod";

// How many products a ProductGrid or a ProductCarousel shows side by side on wide screens (#332,
// D-241): 4 is the look before, the stored default. Phones always show two. No React or Puck here:
// the block schemas, the views and the editor use it.

export const PER_ROW = [4, 3, 5] as const;
export type PerRow = (typeof PER_ROW)[number];

export const perRowShape = { perRow: z.literal(PER_ROW).default(4) };

/** The number a view draws, from props that may come straight from the editor's canvas. */
export function perRowOf(props: { readonly perRow?: unknown }): PerRow {
  return PER_ROW.find((value) => value === props.perRow) ?? 4;
}

/** Literal classes, so Tailwind sees each, and the images' `sizes`: a card's share of the column. */
type Row = { readonly className: string; readonly sizes: string };

/** The grid: three from md, the chosen number from xl. */
export const GRID_ROWS: Readonly<Record<PerRow, Row>> = {
  3: {
    className: "md:grid-cols-3",
    sizes: "(min-width: 1440px) 459px, (min-width: 768px) 33vw, 50vw",
  },
  4: {
    className: "md:grid-cols-3 xl:grid-cols-4",
    sizes: "(min-width: 1440px) 344px, (min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw",
  },
  5: {
    className: "md:grid-cols-3 xl:grid-cols-5",
    sizes: "(min-width: 1440px) 276px, (min-width: 1280px) 20vw, (min-width: 768px) 33vw, 50vw",
  },
};

/** The carousel: the chosen number to the view from md, five only from xl. */
export const CAROUSEL_ROWS: Readonly<Record<PerRow, Row>> = {
  3: {
    className: "md:auto-cols-[calc(100%/3)]",
    sizes: "(min-width: 1440px) 459px, (min-width: 768px) 33vw, 50vw",
  },
  4: {
    className: "md:auto-cols-[25%]",
    sizes: "(min-width: 1440px) 344px, (min-width: 768px) 25vw, 50vw",
  },
  5: {
    className: "md:auto-cols-[25%] xl:auto-cols-[20%]",
    sizes: "(min-width: 1440px) 276px, (min-width: 1280px) 20vw, (min-width: 768px) 25vw, 50vw",
  },
};
