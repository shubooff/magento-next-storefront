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

/** The connect options for the container's browser, launched with GRAYSCALE_ARGS when asked. */
export function connectOptions({ grayscale = false } = {}) {
  return {
    exposeNetwork: EXPOSE_NETWORK,
    ...(grayscale
      ? { headers: { "x-playwright-launch-options": JSON.stringify({ args: GRAYSCALE_ARGS }) } }
      : {}),
  };
}
