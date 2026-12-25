import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const BUILD = ".next-e2e";
/** One per worker; scripts/e2e.mjs removes what a stopped run left. */
const COLD = `.next-e2e-cold-${process.pid}`;

/**
 * The compiler's cache, more than half of the build, which `next start` never reads; and what a running
 * server stores of the pages it renders (Next.js 16.4), these two included once another spec asked.
 */
const NOT_COPIED = [path.join(BUILD, "cache"), path.join(BUILD, "server/route-cache")];

/**
 * A copy of the run's build that lists none of `pages` ("/default/x-product/<key>"), as if
 * generateStaticParams had left them out: the warm-up lists every page the recordings hold, so none is
 * unlisted by itself. What the build stored of them, and of the views under them, goes too. Returns the
 * copy's folder, for `NEXT_DIST_DIR`.
 */
export function coldBuildWithout(pages: readonly string[]): { dir: string; remove: () => void } {
  const remove = () => rmSync(COLD, { recursive: true, force: true });
  remove();
  cpSync(BUILD, COLD, {
    recursive: true,
    // Its links name folders of node_modules.
    verbatimSymlinks: true,
    filter: (source) => !NOT_COPIED.includes(source),
  });
  const file = path.join(COLD, "prerender-manifest.json");
  const manifest = JSON.parse(readFileSync(file, "utf8")) as { routes: Record<string, unknown> };
  for (const page of pages) {
    // A page under another key would stay listed, and look like a fault of the shop.
    if (!(page in manifest.routes)) throw new Error(`the build does not list ${page}`);
    for (const route of Object.keys(manifest.routes)) {
      if (route === page || route.startsWith(`${page}/`)) delete manifest.routes[route];
    }
    const folder = path.join(COLD, "server/app", path.dirname(page));
    if (!existsSync(`${path.join(COLD, "server/app", page)}.html`)) {
      throw new Error(`the build stores no page of ${page}`);
    }
    for (const name of readdirSync(folder)) {
      if (name === path.basename(page) || name.startsWith(`${path.basename(page)}.`)) {
        rmSync(path.join(folder, name), { recursive: true, force: true });
      }
    }
  }
  writeFileSync(file, JSON.stringify(manifest));
  return { dir: COLD, remove };
}
