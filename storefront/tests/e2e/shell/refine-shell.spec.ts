import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

import { requiredTestEnv } from "../support/env";
import { startForwarder, startOwnServer } from "../support/own-server";
import type { Forwarder } from "../support/own-server";
import { RESUME_MARKER, staticShell } from "../support/static-shell-html";

// A category's refine view (a page, sort or filter) is blocking (`instant = false`, D-193), which
// turns `next build`'s own check of its shell off (spec 00 rule 8's build half). So this checks the
// two things a shopper gets before Magento has answered with the refined listing:
//
// 1. On a visit, the document's prelude: the frame with its heading, and the refine page's
//    placeholder for its grid. The prelude is rendered for the request, so it depends on Magento's
//    speed: a listing read before the cut stands in it with its own products in place of the
//    placeholder, a fuller answer (15 % of the answers on a busy machine; three tries for one with
//    the placeholder failed CI once, #757). So the listing's read is held here, on a server of the
//    test's own, and every answer is the same. A page that waits for its listing outside its
//    boundary fails this.
// 2. On a click, what the link prefetched: the route's stored segments, the same for every request.
//    A request-time read outside a boundary (`connection()`, `cookies()`, `searchParams`) leaves the
//    layout's frame or the page's placeholder out of them, and the click waits for the server; the
//    held document hides that, since such a read is answered at once.

test.use({ javaScriptEnabled: false });

/** The refined listing's read (lib/catalog/operations.ts); the frame's own is `CategoryListing`. */
const REFINED_READ = "CategoryProducts";

/** Far above the time a prelude takes; one that waits for the held read never comes. */
const PRELUDE_MS = 10_000;

let forwarder: Forwarder | undefined;
let server: Awaited<ReturnType<typeof startOwnServer>> | undefined;

test.beforeAll(async () => {
  test.setTimeout(90_000);
  const upstream = new URL(requiredTestEnv("MAGENTO_GRAPHQL_URL"));
  forwarder = await startForwarder(upstream);
  server = await startOwnServer({
    MAGENTO_GRAPHQL_URL: `http://127.0.0.1:${forwarder.port}${upstream.pathname}`,
  });
});

test.afterAll(async () => {
  server?.stop();
  await forwarder?.close();
});

/** The document of `url` up to the end of its prelude, which must come within `PRELUDE_MS`. */
async function requestPrelude(url: string): Promise<string> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), PRELUDE_MS);
  let document = "";
  try {
    const response = await fetch(url, { signal: stop.signal });
    expect(response.status).toBe(200);
    expect(response.headers.get("x-nextjs-postponed")).toBe("1");
    for await (const text of response.body!.pipeThrough(new TextDecoderStream())) {
      document += text;
      if (document.includes(RESUME_MARKER)) return document;
    }
  } catch (error) {
    if (!stop.signal.aborted) throw error;
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
  throw new Error(
    `${url} sent no prelude while Magento worked on its listing (${document.length} characters in ${PRELUDE_MS} ms)`,
  );
}

/** What the refine route has stored for a router's prefetch: every segment, in one answer. */
async function storedSegments(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { rsc: "1", "next-router-prefetch": "1", "next-router-segment-prefetch": "/_full" },
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("x-nextjs-prerender"), "the answer is the stored one").toBe("1");
  return response.text();
}

for (const path of ["/e2e/paging?p=2", "/e2e/paging?color=4"]) {
  test(`${path} is answered from a shell holding its frame while its listing is read`, async ({
    page,
  }) => {
    const url = server!.base + path;
    // The frame's own reads are cached from here on.
    // Read to its end, so none of its own reads is left to be held.
    const warm = await fetch(url);
    expect(warm.status).toBe(200);
    await warm.text();

    const release = forwarder!.hold(REFINED_READ);
    let shell: string;
    try {
      shell = staticShell(await requestPrelude(url), true).html;
    } finally {
      release();
    }
    await page.route(url, (route) => route.fulfill({ contentType: "text/html", body: shell }));
    await page.goto(url);

    const main = page.locator('main[data-template="category"]');
    await expect(main.getByRole("heading", { level: 1, name: "E2E paging" })).toBeVisible();
    await expect(
      main
        .getByRole("navigation", { name: en.category.breadcrumb })
        .getByRole("link", { name: "E2E fixtures", exact: true }),
    ).toBeVisible();
    await expect(
      main.locator('div[aria-busy="true"][data-slot="product-grid"]').filter({ visible: true }),
    ).toHaveCount(1);
  });
}

/** An element of a segment (`["$","div",key,{…}`) with these props, in any order. */
function holdsElement(segments: string, tag: string, props: readonly string[]): boolean {
  return segments
    .split('["$","')
    .some((element) => element.startsWith(`${tag}"`) && props.every((it) => element.includes(it)));
}

test("the refine view's prefetched segments hold its frame and its grid's placeholder", async () => {
  // `/e2e/paging` is a category the build lists, so its segments are stored from the start.
  const segments = await storedSegments(`${server!.base}/e2e/paging?p=2`);
  expect(holdsElement(segments, "h1", ['"children":"E2E paging"']), "the layout's frame").toBe(
    true,
  );
  // A <div>: the listing's own grid, busy while its prices are read, is a <ul>.
  expect(
    holdsElement(segments, "div", ['"aria-busy":', '"data-slot":"product-grid"']),
    "the page's placeholder",
  ).toBe(true);
});
