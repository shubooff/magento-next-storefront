// The card-to-product image morph (spec 07 section 8, spec 11 section 1.1, D-134): the clicked
// product card's image and the product page's main image. Only those two ever carry the pair's name:
// the clicked card's image box, armed by the card's link in the click (`product-card-link.tsx`,
// `image-morph-source.tsx`), and the product page's main image, which renders its
// `<ViewTransition>` only on that navigation (`image-morph-context.tsx`). The link arms the morph
// only when its product page's prefetch has answered, reduced motion is off and the browser has
// view transitions.

/** The view transition class of the pair; `tokens.css` gives it its motion. */
export const IMAGE_MORPH = "product-image-morph";

/** The event the card's link sends its own card when the morph starts (`image-morph-source.tsx`). */
export const IMAGE_MORPH_EVENT = "product-image-morph";

/**
 * How soon after the click the product page must render for its image to join the morph (D-235). A
 * page the router already holds renders within about 40 ms of the click, on a slow phone within
 * about 200 ms; one it has to fetch renders after a network round trip, on a slow connection far
 * later, and then the navigation is a plain one.
 */
export const IMAGE_MORPH_WINDOW_MS = 250;

/** One name per product (a CSS ident: anything but letters, digits and `-` is escaped). */
export function imageMorphName(urlKey: string): string {
  const ident = urlKey.replace(
    /[^a-zA-Z0-9-]/g,
    (char) => `_${char.codePointAt(0)!.toString(16)}_`,
  );
  return `product-image-${ident}`;
}

/** Whether a page that rendered at `now` for a morph started at `startedAt` joins it. */
export function inMorphWindow(startedAt: number, now: number): boolean {
  return now >= startedAt && now - startedAt <= IMAGE_MORPH_WINDOW_MS;
}

/** The element's box is on the page (not hidden, not empty). */
export function visibleBox(element: Element): DOMRect | null {
  if (typeof element.checkVisibility === "function" && !element.checkVisibility()) return null;
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0 ? box : null;
}
