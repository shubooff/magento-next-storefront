import path from "node:path";

import type { Page } from "@playwright/test";

// Media files Magento does not hold in either project (spec 04, section 4.4's acceptance tree names
// them): the browser tests serve them at their URLs. The poster is large and detailed enough for
// Chromium to count it as an LCP candidate; the loop is 2 s of VP8, which Chromium plays.

// Playwright runs from storefront/ and loads specs as CommonJS, without import.meta.
const MEDIA = path.join(process.cwd(), "tests/fixtures/media");
export const HERO_LOOP = path.join(MEDIA, "hero-loop.webm");
const HERO_POSTER = path.join(MEDIA, "hero-poster.jpg");

export const HERO_LOOP_URL = /\/media\/wysiwyg\/storefront\/e2e\/hero-loop\.webm$/;
const HERO_POSTER_URL = /\/img\/\d+\/wysiwyg\/storefront\/e2e\/linen-edit\.png(?:\?.*)?$/;

/** Serves the acceptance tree's Hero poster and background loop; returns the loop's requests as they are sent. */
export async function serveHeroMedia(page: Page): Promise<string[]> {
  const requested: string[] = [];
  page.on("request", (request) => {
    if (HERO_LOOP_URL.test(request.url())) requested.push(request.url());
  });
  await page.route(HERO_LOOP_URL, (route) =>
    route.fulfill({ path: HERO_LOOP, contentType: "video/webm" }),
  );
  await page.route(HERO_POSTER_URL, (route) =>
    route.fulfill({ path: HERO_POSTER, contentType: "image/jpeg" }),
  );
  return requested;
}
