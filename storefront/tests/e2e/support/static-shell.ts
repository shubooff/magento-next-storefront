import type { APIRequestContext, Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { staticShell } from "./static-shell-html";
import type { StaticShell } from "./static-shell-html";

// The static shell is the document's prelude, with the segments React outlined inside it moved into
// place (static-shell-html.ts; D-061). Static-shell tests read it from the document rather than with
// instant(): this harness exposes the Instant Navigation testing API in the build only, so instant()
// holds back nothing on an initial load, and turning the API on in `next start` would also stop
// Next.js from upgrading shells for parameters generateStaticParams did not list (#164).

export interface ShellOptions {
  /**
   * Request the path once first, so a page that is generated on its first request (a parameter
   * generateStaticParams did not list) is judged by its generated shell rather than its fallback.
   */
  warm?: boolean;
  /**
   * Whether the page has request-time parts, so its response must say `x-nextjs-postponed: 1`.
   * Most shop pages have (their request-time holes); the home and CMS pages have none since the
   * cart badge is read by the browser (D-112), so they pass false. Checked, because without the
   * header the whole document, request-time content included, would count as the shell.
   */
  postponed?: boolean;
  /** The status the page answers with: 404 for the not-found page. */
  status?: number;
}

/** The static shell of `path`, as served to a browser. */
export async function readStaticShell(
  request: APIRequestContext,
  path: string,
  { warm = false, postponed = true, status = 200 }: ShellOptions = {},
): Promise<StaticShell> {
  if (warm) expect((await request.get(path)).status()).toBe(status);
  const response = await request.get(path);
  expect(response.status()).toBe(status);
  expect(
    response.headers()["x-nextjs-postponed"] === "1",
    `${path} answers with x-nextjs-postponed: 1 exactly when it has request-time parts`,
  ).toBe(postponed);
  return staticShell(await response.text(), postponed);
}

/**
 * Loads only the static shell of `path` into `page`, served at the page's own URL so its
 * stylesheets load and `toBeVisible()` means what it says. The page needs `javaScriptEnabled:
 * false`, or the shell's scripts would fetch the rest.
 */
export async function loadStaticShell(
  page: Page,
  request: APIRequestContext,
  path: string,
  options: ShellOptions = {},
): Promise<StaticShell> {
  const shell = await readStaticShell(request, path, options);
  await page.route(
    (url) => url.pathname + url.search === path,
    (route) =>
      route.fulfill({ status: options.status ?? 200, contentType: "text/html", body: shell.html }),
  );
  await page.goto(path);
  return shell;
}
