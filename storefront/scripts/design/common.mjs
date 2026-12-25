// Values and helpers the scripts and the design tests share. No `import.meta` here: Playwright
// loads the tests (and what they import) as CommonJS.

import { createHash } from "node:crypto";

/** The colour image slots and masked elements are painted, on boards and pages alike. */
export const MASK_COLOUR = "#ff00ff";

/** The canvas's placeholder image slots (nl-tokens.css). */
export const BOARD_SLOTS = [".wf-img"];

export function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

/** Playwright's tunnel from the container's browser to the host's loopback (browser.mjs). */
export const EXPOSE_NETWORK = "<loopback>";

/**
 * The flags of a board whose `antialias` is "grayscale" (spec 11, section 3.1): text without LCD
 * anti-aliasing, as Chromium draws a composited overlay (a fixed sheet with a shadow) in the shop,
 * where the board draws the same panel as a plain element with LCD anti-aliasing.
 */
export const GRAYSCALE_ARGS = ["--disable-lcd-text"];

/**
 * The flags of every browser whose pictures are compared: the export's, and the one of
 * tests/design/boards.spec.ts (#746). The performance and motion checks run without them, since a
 * shopper's browser paints without them. Chromium repaints only
 * the changed part of a tile it has drawn already, and a rounded corner on a half pixel patched that way
 * differs by a shade from one drawn at once. Whether a late change (an import, a hover colour's
 * transition) comes before or after the first drawing varies from run to run, so a tile is always drawn
 * whole.
 */
export const STEADY_ARGS = ["--disable-partial-raster"];

/** The connect options for a browser that renders for comparison, with GRAYSCALE_ARGS too when asked. */
export function connectOptions({ grayscale = false } = {}) {
  const args = [...STEADY_ARGS, ...(grayscale ? GRAYSCALE_ARGS : [])];
  return {
    exposeNetwork: EXPOSE_NETWORK,
    headers: { "x-playwright-launch-options": JSON.stringify({ args }) },
  };
}
