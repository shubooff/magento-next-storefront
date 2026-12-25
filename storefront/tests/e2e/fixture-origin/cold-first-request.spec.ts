import { expect, test } from "@playwright/test";

import { coldBuildWithout } from "../support/cold-build";
import { requiredTestEnv } from "../support/env";
import { startForwarder, startOwnServer } from "../support/own-server";
import type { Forwarder } from "../support/own-server";
import { RESUME_MARKER } from "../support/static-shell-html";

// The first request for a category or product that the build did not list, on a fresh `next start`
// (#575). Every other shell test asks once before it looks (`warm: true`), or asks for a listed page.
// D-193 decides what the first visitor gets: the response waits for the page's render, with no
// placeholder before it, and holds the frame in place; then it is stored, and the next visitor waits
// for nothing.

const PAGES = [
  {
    name: "category",
    path: "/e2e/paging",
    // The recordings' uid of /e2e/paging, as the proxy writes it.
    route: "/default/x-category/Mzg",
    read: "CategoryListing",
    heading: "E2E paging",
    region: '[data-slot="category-header"]',
  },
  {
    name: "product",
    path: "/e2e-virtual",
    route: "/default/x-product/e2e-virtual",
    read: "Product",
    heading: "E2E Virtual",
    region: '[data-slot="product-summary"]',
  },
] as const;

/** Long enough for a fallback shell to have been sent; the pages render in under 0.3 s. */
const HELD_MS = 1_500;

/** The page is stored beside the first answer, in well under a second. */
const STORED_MS = 3_000;

/** Whether the server has `url`'s page stored, as it tells the router's prefetch of it. */
async function storedState(url: string): Promise<string | null> {
  const response = await fetch(url, {
    headers: { rsc: "1", "next-router-prefetch": "1", "next-router-segment-prefetch": "/_tree" },
  });
  expect(response.status).toBe(200);
  return response.headers.get("x-nextjs-cache");
}

/** Requests `url`; `onByte` runs at the page's first byte (its headers come before the render ends). */
async function requestPage(url: string, onByte = () => {}): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  expect(response.status).toBe(200);
  let document = "";
  for await (const text of response.body!.pipeThrough(new TextDecoderStream())) {
    if (document === "") onByte();
    document += text;
  }
  return document;
}

let build: ReturnType<typeof coldBuildWithout> | undefined;
let forwarder: Forwarder | undefined;
let server: Awaited<ReturnType<typeof startOwnServer>> | undefined;

test.beforeAll(async () => {
  test.setTimeout(90_000);
  build = coldBuildWithout(PAGES.map((page) => page.route));
  const upstream = new URL(requiredTestEnv("MAGENTO_GRAPHQL_URL"));
  forwarder = await startForwarder(upstream);
  server = await startOwnServer({
    NEXT_DIST_DIR: build.dir,
    MAGENTO_GRAPHQL_URL: `http://127.0.0.1:${forwarder.port}${upstream.pathname}`,
  });
});

test.afterAll(async () => {
  server?.stop();
  await forwarder?.close();
  build?.remove();
});

for (const target of PAGES) {
  test(`an unlisted ${target.name}'s first request waits for its page, and the next does not`, async ({
    browser,
  }) => {
    const url = server!.base + target.path;
    let release = forwarder!.hold(target.read);
    let begun = false;
    const first = requestPage(url, () => {
      begun = true;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, HELD_MS));
      expect(begun, "nothing of the page is sent before it has rendered").toBe(false);
    } finally {
      release();
    }
    const documents = [await first];

    // Asked once: a page that was not stored answers MISS here, and only then HIT.
    await new Promise((resolve) => setTimeout(resolve, STORED_MS));
    expect(await storedState(url), "the first request stored the page").toBe("HIT");

    // The same read held again: the next visitor waits for none.
    release = forwarder!.hold(target.read);
    try {
      documents.push(await requestPage(url));
      for (const document of documents) {
        const cut = document.indexOf(RESUME_MARKER);
        expect(cut, "the prelude ends where the resumed render starts").toBeGreaterThan(0);
        // As first-paint.spec.ts: what is visible in the prelude as served, with no reveal's script.
        const context = await browser.newContext({ javaScriptEnabled: false });
        try {
          const page = await context.newPage();
          await page.route(
            (requested) => requested.href === url,
            (route) => route.fulfill({ contentType: "text/html", body: document.slice(0, cut) }),
          );
          await page.goto(url);
          await expect(page.locator(target.region)).toBeVisible();
          await expect(page.getByRole("heading", { level: 1, name: target.heading })).toBeVisible();
        } finally {
          await context.close();
        }
      }
    } finally {
      release();
    }
  });
}
