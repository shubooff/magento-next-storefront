// Rendering canvas boards offline (spec 11, section 3.2): a static server for the pinned canvas,
// fonts from design/fonts/ in place of Google's, and the board's props (notes hidden, theme).

import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DESIGN = path.join(APP, "design");
export const SOURCE = path.join(DESIGN, "source");
export const CANVAS = path.join(SOURCE, "canvas");
export const RUNTIME = path.join(SOURCE, "runtime/dc-runtime.js");
export const FONTS = path.join(DESIGN, "fonts");
export const REFERENCE = path.join(DESIGN, "reference");

export { BOARD_SLOTS, MASK_COLOUR, sha256 } from "./common.mjs";
import { sha256 } from "./common.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

export function readCanvas() {
  return JSON.parse(readFileSync(path.join(CANVAS, "canvas.json"), "utf8"));
}

/** The board's `data-props` declaration: `{ theme: { default }, notes: … }`. */
export function boardProps(file) {
  const source = readFileSync(path.join(CANVAS, file), "utf8");
  const match = /data-props='([^']*)'/.exec(source);
  return match ? JSON.parse(match[1]) : {};
}

/**
 * A board file whose declared prop defaults are replaced, so it boots straight into its final state
 * (notes hidden, the theme). Setting props after boot repaints text from one scheme into the other,
 * and Chromium's glyph cache then left a pixel or two different between runs.
 */
export function withDefaults(html, overrides) {
  return html.replace(/data-props='([^']*)'/, (_, json) => {
    const props = JSON.parse(json);
    for (const [name, value] of Object.entries(overrides)) {
      props[name] = { ...props[name], default: value };
    }
    return `data-props='${JSON.stringify(props)}'`;
  });
}

const IMPORTED_BOARD = /<dc-import\b[^>]*?\sname=["']([^"'{]+)["']/g;
// A file of the canvas's own: no address with a scheme or a host, and its path without query or hash.
const LINKED =
  /<(?:link|script)\b[^>]*?\s(?:href|src)=["'](?![a-z][a-z\d+.-]*:|\/\/)([^"'{?#]+)[^"'{]*["']/gi;

/**
 * What a board is drawn from (#755): its own file, the boards it imports and theirs, the stylesheets and
 * scripts they link (the design system's bundle, the canvas's tokens), the runtime and the fonts that
 * fonts.json names (not the folder's listing: a stray `.DS_Store` would change every board's hash on
 * one machine only). As sorted absolute paths; throws on one that is not in the pinned source.
 */
export function sourcesOf(board, { canvas = CANVAS, runtime = RUNTIME, fonts = FONTS } = {}) {
  const named = path.join(fonts, "fonts.json");
  const faces = JSON.parse(readFileSync(named, "utf8"));
  const found = new Set([runtime, named, ...faces.map(({ file }) => path.join(fonts, file))]);
  const queue = [path.join(canvas, board)];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (found.has(file)) continue;
    if (!existsSync(file)) throw new Error(`${board}: ${path.relative(canvas, file)} is missing`);
    found.add(file);
    if (!file.endsWith(".html")) continue;
    const html = readFileSync(file, "utf8");
    for (const [, name] of html.matchAll(IMPORTED_BOARD))
      queue.push(path.join(canvas, `${name}.dc.html`));
    for (const [, link] of html.matchAll(LINKED))
      if (path.basename(link) !== "support.js") queue.push(path.join(canvas, link));
  }
  return [...found].sort();
}

/** One sha256 of everything a board is drawn from, which index.json keeps beside its reference. */
export function sourceHash(board, options = {}) {
  const base = path.dirname(options.canvas ?? CANVAS);
  return sha256(
    sourcesOf(board, options)
      .map((file) => {
        const name = path.relative(base, file).split(path.sep).join("/");
        return `${name} ${sha256(readFileSync(file))}\n`;
      })
      .join(""),
  );
}

/** Serves design/source/canvas/ on 127.0.0.1; `/support.js` is the canvas type's runtime. */
export function startCanvasServer() {
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    const name = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const file = name === "support.js" ? RUNTIME : path.join(CANVAS, name);
    if (!file.startsWith(CANVAS) && file !== RUNTIME) {
      response.writeHead(403).end();
      return;
    }
    if (!existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    const props = url.searchParams.get("props");
    response.end(
      props ? withDefaults(readFileSync(file, "utf8"), JSON.parse(props)) : readFileSync(file),
    );
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ origin: `http://localhost:${port}`, close: () => server.close() });
    });
  });
}

/** design/fonts/fonts.json: the build's @font-face rules, renamed to the families boards ask for. */
export function readFonts() {
  const file = path.join(FONTS, "fonts.json");
  if (!existsSync(file)) {
    throw new Error("design/fonts/fonts.json is missing; run pnpm design:fonts after a build");
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

/** The CSS a board gets in place of fonts.googleapis.com's: the build's own font files. */
export function fontCss(fonts) {
  return fonts
    .map((face) =>
      [
        "@font-face {",
        `  font-family: '${face.family}';`,
        `  font-style: ${face.style};`,
        `  font-weight: ${face.weight};`,
        ...(face.stretch ? [`  font-stretch: ${face.stretch};`] : []),
        `  font-display: block;`,
        `  src: url(https://fonts.gstatic.com/s/design/${face.file}) format('woff2');`,
        ...(face.unicodeRange ? [`  unicode-range: ${face.unicodeRange};`] : []),
        "}",
      ].join("\n"),
    )
    .join("\n");
}

/**
 * Routes a context's requests: the canvas server answers itself (loopback), Google's fonts come from
 * design/fonts/, and anything else external fails the render (collected in `blocked`).
 */
export async function routeOffline(context) {
  const fonts = readFonts();
  const css = fontCss(fonts);
  const blocked = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return route.continue();
    if (url.hostname === "fonts.googleapis.com") {
      return route.fulfill({ status: 200, contentType: "text/css", body: css });
    }
    if (url.hostname === "fonts.gstatic.com") {
      const name = path.basename(url.pathname);
      const file = path.join(FONTS, name);
      if (fonts.some((face) => face.file === name) && existsSync(file)) {
        return route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(file) });
      }
    }
    if (url.protocol === "data:" || url.protocol === "blob:") return route.continue();
    blocked.push(url.href);
    return route.abort("blockedbyclient");
  });
  return blocked;
}

/**
 * Runs in a board before anything of its own: no CSS animation ever starts (#776). Under reduced motion
 * the design system's still run, for 0.01 ms after their delay, and one that Chromium has drawn a frame of is
 * painted in a layer of its own, where a shape on a fraction of a pixel (a loading bar) has other shades
 * at its edges. Whether a frame falls into that moment varies from run to run. The shop turns its pulse
 * off under reduced motion as well (`motion-reduce:animate-none`).
 */
export function withoutAnimations() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("*, ::before, ::after { animation: none !important; }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

/**
 * Opens a board in its final state: booted with notes hidden and its theme, fonts loaded, network
 * idle. The board's root element is its first `.wf` (the board file's own frame).
 */
export async function openBoard(page, origin, file, theme) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(withoutAnimations);
  const props = { notes: false, ...(theme ? { theme } : {}) };
  await page.goto(`${origin}/${file}?props=${encodeURIComponent(JSON.stringify(props))}`, {
    waitUntil: "load",
  });
  await page.waitForFunction(
    () => typeof window.__dcRootName === "function" && window.__dcRootName(),
  );
  await page.waitForLoadState("networkidle");
  // Imports stream in; wait until no placeholder or streaming host is left.
  await page.waitForFunction(
    () =>
      !document.querySelector(
        ".sc-placeholder, .sc-streaming, .sc-streaming-html, .sc-has-error",
      ) &&
      document.querySelectorAll(".wf-tag").length ===
        [...document.querySelectorAll(".wf-tag")].filter(
          (tag) => getComputedStyle(tag).display === "none",
        ).length,
    null,
    { timeout: 30_000 },
  );
  // x-imports of the design system's components resolve on a timer; wait for the DOM to settle.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        let timer = setTimeout(done, 500);
        const observer = new MutationObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(done, 500);
        });
        function done() {
          observer.disconnect();
          resolve();
        }
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      }),
  );
  await page.evaluate(() => document.fonts.ready);
  // The design system's components transition their colours (120 ms), and setting the theme prop
  // starts those transitions; wait until every finite animation has finished.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" ||
          animation.effect?.getComputedTiming().endTime === Infinity,
      ),
  );
  // Two frames, so the last layout is painted.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  return errors;
}

/** The renders a board gets: its own scheme, and dark when it has a light-default theme prop. */
export function rendersOf(entry) {
  const renders = [{ folder: "", theme: undefined }];
  if (entry.themeProp && entry.theme === "light" && entry.page !== "emails") {
    renders.push({ folder: "dark", theme: "dark" });
  }
  return renders;
}
