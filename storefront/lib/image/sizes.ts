// One `sizes` value per component family (spec 03, section 7), written for Tailwind's default
// breakpoints (md 768 px, lg 1024 px, xl 1280 px) and the layouts of spec 03: listing tiles two to
// a row, three from md, three beside the 14rem filter panel from lg, four in the 80rem container
// from xl; the product gallery full width, then half from md; heroes and Magento HTML content full width.
// lib/image/props.ts builds the srcset from the ladder; these tell the browser which step to pick.
export const IMAGE_SIZES = {
  tile: "(min-width: 1280px) 240px, (min-width: 1024px) calc((100vw - 18rem) / 3), (min-width: 768px) 33vw, 50vw",
  /** The product's main image: full width, then its half of the 1440 px column from md (DS-8). */
  gallery: "(min-width: 1440px) 664px, (min-width: 768px) 50vw, 100vw",
  /** The gallery's thumbnails, six to the image's width. */
  thumb: "(min-width: 1440px) 104px, (min-width: 768px) 8vw, 16vw",
  /** A product rail's cards: four to the 1440 px column from md, two on phones (DS-8). */
  rail: "(min-width: 1440px) 344px, (min-width: 768px) 25vw, 50vw",
  /** The full-screen gallery: the viewport. */
  fullScreen: "100vw",
  hero: "100vw",
  /**
   * The Hero block's image: full width, then beside its words from md, where the row never wraps
   * (the Home boards, DS-11): 55–58 % of the window between md and 1440 px.
   */
  heroSplit: "(min-width: 1440px) 797px, (min-width: 768px) 58vw, 100vw",
  /** The Hero's image edge to edge (D-133): beside its words from md, across the window. */
  heroSplitEdge: "(min-width: 768px) 58vw, 100vw",
  /** Category tiles: six to the 1440 px column from md, two on phones (DS-11). */
  categoryTile: "(min-width: 1440px) 230px, (min-width: 768px) 17vw, 50vw",
  /** The MediaText block's image: about half the column from md, where the row never wraps (DS-11). */
  mediaText: "(min-width: 1440px) 704px, (min-width: 768px) 50vw, 100vw",
  content: "(min-width: 1024px) 66vw, 100vw",
  /**
   * The Image block, and the Promo on a page (#721): the width of a CMS page's or block's column
   * (`CMS_PAGE_MAIN`, 1376 px inside the 1440 px container from 1440 px), the window below it;
   * narrower inside a Columns block, where this asks for a larger file than needed rather than a
   * blurred one.
   */
  block: "(min-width: 1440px) 1376px, 100vw",
} as const;

export type ImageFamily = keyof typeof IMAGE_SIZES;
