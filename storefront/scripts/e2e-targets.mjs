// Which browser-test specs a change needs (D-104): the specs of the fixture-origin and local-Magento
// Playwright projects (tests/e2e/) that exercise what the diff changed. Used by check:local in every
// tier; the whole suites run only when asked for (`check:local --all-e2e`).
//
// The method, on the import graph of scripts/design/targets.mjs: a spec depends on its own imports
// (support files) and on the app files behind every path it names. A path names a test page
// (`/default/e2e/<name>`, tests/e2e/pages/ or editor-pages/), the editor (`/editor/…`, under the
// root layout), a route handler (`/api/…`, `/sitemap…`, `/robots.txt`), the home page, search, or a
// URL of Magento's space, whose kind (category, product, CMS page or unknown, the 404) comes from
// the fixture origin's `Route` recordings; a path built at run time counts as every kind, and so
// does an unrecorded literal path in a spec only the local-Magento project runs (a spec the fixture
// origin runs can visit only recorded URLs, D-057). The closure of those files is what the spec
// depends on; a changed file selects every spec whose closure holds it, and a changed spec selects
// itself. A route handler is also reached through the files that name its path: its change selects
// the specs whose closure holds one of them. The inputs of every page (dependencies, the Next.js
// configuration, the proxy and instrumentation with what they import at run time, the e2e and
// build-check scripts, the fixture origin's server) select every spec, and so does a handler the
// proxy rewrites to (any request can end there, as at unavailable-page); a recording selects the
// specs reaching the file that sends its operation (every fixture-origin spec when the proxy sends
// it, as `Route`); a change to Magento's code (`magento/`, not Markdown) selects every spec of the
// local-Magento project. Docs, unit tests, the design harness and generated GraphQL types select
// nothing.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  closure,
  filesUnder,
  GENERATED,
  importGraph,
  LAYOUTS,
  proxyClosure,
  routeHandlers,
  SHOP,
} from "./design/targets.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Inputs of every spec (storefront-relative), with why. */
const EVERY_SPEC = [
  [/^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/, "dependencies"],
  [/^(next\.config\.ts|tsconfig\.json|proxy\.ts|instrumentation\.ts)$/, "the app's configuration"],
  [
    /^(playwright\.config\.ts|scripts\/(e2e|build-stamp|check-shell-tags|check-bundles)\.mjs)$/,
    "the browser-test harness",
  ],
  [/^tests\/fixtures\/server\.mjs$/, "the fixture origin"],
];
const EVERY_SPEC_ROOT = [[/^package\.json$/, "the root package.json"]];

/** Paths that are Magento's or a third party's, never the storefront's pages. */
const NOT_A_PAGE = /^\/(rest|graphql|media|static|img|pub|admin|api\/v1|_next|__)(\/|$)|^\/__/;
/** What a URL path looks like; anything else after a quote is not one (a regex, a separator). */
const URL_PATH = /^\/[A-Za-z0-9_\-./~%]*$/;

const KINDS = {
  home: [`${SHOP}/page.tsx`],
  category: [`dir:${SHOP}/x-category`],
  product: [`dir:${SHOP}/x-product`],
  cms: [`dir:${SHOP}/x-cms`],
  notFound: ["app/global-not-found.tsx", `${SHOP}/not-found.tsx`, "app/[store]/not-found.tsx"],
};
const PAGE_FRAME = [
  ...LAYOUTS,
  `${SHOP}/error.tsx`,
  `${SHOP}/not-found.tsx`,
  "app/[store]/not-found.tsx",
  "app/global-error.tsx",
];
/** What builds and serves the browser tests: with what they import, every spec's input. */
const HARNESS = ["playwright.config.ts", "scripts/e2e.mjs", "tests/fixtures/server.mjs"];

/** URL (without the leading slash) → kind, from the fixture origin's Route recordings. */
export function routeKinds(app = APP) {
  const dir = path.join(app, "tests/fixtures/origin/Route");
  const kinds = new Map();
  if (!existsSync(dir)) return kinds;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const recording = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
    const url = recording.variables?.url;
    const route = recording.response?.data?.route;
    if (typeof url !== "string") continue;
    const type = route?.type;
    kinds.set(
      url.replace(/^\/|\/$/g, ""),
      type === "CATEGORY"
        ? "category"
        : type === "PRODUCT"
          ? "product"
          : type === "CMS_PAGE"
            ? "cms"
            : route
              ? undefined
              : "notFound",
    );
  }
  return kinds;
}

/**
 * A path literal: a string starting with "/", or the rest of a template after an origin
 * (`${base}/x`, `${origin}/x`); group 2 is set when the path continues with a run-time value.
 */
const PATH =
  /(?:["'`]|\$\{(?:base|origin|baseURL|baseUrl|BASE|ORIGIN|[\w.]*[Oo]rigin)\})(\/[^"'`\s$?#]*)(\$\{)?/g;
/** `const NAME = "literal"` (also exported): substituted into templates that use it. */
const CONSTANT = /\bconst\s+([A-Za-z_]\w*)\s*=\s*(["'`])([^"'`$\n]*)\2/g;

/**
 * The app files a path names. `dynamic` when the path continues with a run-time value (`/${x}`).
 * Entries starting with "dir:" are folders.
 */
export function pathEntries(
  urlPath,
  { dynamic = false, kinds, routeHandlers, editorPages, recordedOnly = false },
) {
  if (!URL_PATH.test(urlPath)) return [];
  const pathname = urlPath.replace(/\/+$/, "") || "/";
  if (NOT_A_PAGE.test(pathname)) return [];
  const testPage = pathname.match(/^\/default\/e2e\/([^/]+)/);
  if (testPage)
    return editorPages.has(testPage[1])
      ? [
          "app/[store]/layout.tsx",
          "app/[store]/(editor)/layout.tsx",
          "app/[store]/(editor)/error.tsx",
          `dir:tests/e2e/editor-pages/${testPage[1]}`,
        ]
      : [...PAGE_FRAME, `dir:tests/e2e/pages/${testPage[1]}`];
  // The root layout (<html>, the tokens, the fonts, the locale) and the global error boundary wrap
  // the editor's routes too.
  if (/^\/(default\/)?editor(\/|$)/.test(pathname))
    return ["app/[store]/layout.tsx", "app/global-error.tsx", "dir:app/[store]/(editor)"];
  const handler = routeHandlers.filter(
    ({ pattern }) =>
      pathname === pattern ||
      pathname.startsWith(`${pattern}/`) ||
      (pattern.includes("*") && pathname.startsWith(pattern.slice(0, pattern.indexOf("*")))),
  );
  if (handler.length) return handler.map(({ file }) => file);
  if (pathname.startsWith("/api/")) return [];
  if (pathname === "/" && !dynamic) return [...PAGE_FRAME, ...KINDS.home];
  if (pathname === "/search" || pathname.startsWith("/search/"))
    return [...PAGE_FRAME, `dir:${SHOP}/search`];
  const known = dynamic ? undefined : kinds.get(pathname.slice(1));
  // A spec that runs against the fixture origin can visit only recorded URLs (an unrecorded request
  // fails the run, D-057): a literal path it names without a recording is not a page it visits.
  if (!known && !dynamic && recordedOnly) return [];
  const list = known ? [known] : ["category", "product", "cms", "notFound", "home"];
  return [...PAGE_FRAME, ...list.flatMap((kind) => KINDS[kind])];
}

/** Every spec of tests/e2e/ (storefront-relative). */
export function specFiles(graph) {
  return [...graph.imports.keys()].filter((file) => /^tests\/e2e\/.*\.spec\.ts$/.test(file)).sort();
}

/** The project(s) a spec runs in (playwright.config.ts's testIgnore). */
export function projectsOf(spec) {
  if (spec.startsWith("tests/e2e/fixture-origin/")) return ["fixture-origin"];
  if (spec.startsWith("tests/e2e/magento/")) return ["magento"];
  return ["fixture-origin", "magento"];
}

/** What each spec depends on: the closure of its own imports and of the app files its paths name. */
export function specClosures(graph, { app = APP, handlers = routeHandlers(graph) } = {}) {
  const kinds = routeKinds(app);
  const editorPages = new Set(
    filesUnder(graph, "tests/e2e/editor-pages").map((file) => file.split("/")[3]),
  );
  const expand = (entries) =>
    entries.flatMap((entry) =>
      entry.startsWith("dir:") ? filesUnder(graph, entry.slice(4)) : [entry],
    );
  return specFiles(graph).map((spec) => {
    const recordedOnly = projectsOf(spec).includes("fixture-origin");
    const own = closure(graph, [spec]);
    const entries = [];
    const sources = [...own].filter(
      (file) => file.startsWith("tests/e2e/") && !/^tests\/e2e\/(editor-)?pages\//.test(file),
    );
    const constants = new Map();
    for (const file of sources)
      for (const [, name, , value] of graph.text.get(file).matchAll(CONSTANT))
        constants.set(name, value);
    for (const file of sources) {
      const text = graph.text
        .get(file)
        .replace(/\$\{([A-Za-z_]\w*)\}/g, (match, name) => constants.get(name) ?? match);
      for (const [, urlPath, dynamic] of text.matchAll(PATH))
        entries.push(
          ...pathEntries(urlPath, {
            dynamic: Boolean(dynamic),
            kinds,
            routeHandlers: handlers,
            editorPages,
            recordedOnly,
          }),
        );
    }
    const pages = expand([...new Set(entries)]);
    const files = closure(graph, [...own, ...pages]);
    // Where the distance to a changed file is measured from (D-109): the spec and its pages' files.
    return { spec, files, roots: [spec, ...pages] };
  });
}

/**
 * The specs `changes` (repository paths) need, per project: { every, specs: [{ spec, why,
 * projects }] }. `every` names the inputs of every spec that changed. `closures` reuses
 * specClosures()'s result.
 *
 * @param {string[]} changes
 * @param {{ graph?: any, app?: string, closures?: any[] }} [options]
 */
export function e2eTargets(changes, { graph = importGraph(), app = APP, closures: given } = {}) {
  const handlers = routeHandlers(graph);
  const closures = given ?? specClosures(graph, { app, handlers });
  const selected = new Map();
  const add = (spec, why, projects = projectsOf(spec)) => {
    const entry = selected.get(spec) ?? { spec, why: [], projects: new Set() };
    if (!entry.why.includes(why)) entry.why.push(why);
    for (const project of projects)
      if (projectsOf(spec).includes(project)) entry.projects.add(project);
    selected.set(spec, entry);
  };
  const every = [];
  const harness = closure(graph, HARNESS);
  const proxy = proxyClosure(graph);
  const everySpec = (why, projects) => {
    every.push(why);
    for (const { spec } of closures) add(spec, why, projects);
  };
  // A file reaches the specs whose closure holds it, and through each route handler that imports
  // it, the specs reaching a file that names the handler's path. A handler the proxy rewrites to
  // (unavailable-page: any request, when Magento is down) reaches every spec; a path the proxy only
  // matches (`/editor/enter`) reaches the specs that name it.
  const rewritesTo = (namer, url) =>
    proxy.has(namer) &&
    new RegExp(`\\brewrite\\([^)]*["'\`]${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`).test(
      graph.text.get(namer),
    );
  const reach = (file, why = file, projects = undefined) => {
    for (const { spec, files } of closures) if (files.has(file)) add(spec, why, projects);
    for (const handler of handlers) {
      if (!handler.files.has(file)) continue;
      for (const namer of handler.namers) {
        const through = `${why} (through ${handler.file}, named in ${namer})`;
        if (rewritesTo(namer, handler.url)) everySpec(through, projects);
        else
          for (const { spec, files } of closures)
            if (files.has(namer)) add(spec, through, projects);
      }
    }
  };
  for (const change of changes) {
    const root = EVERY_SPEC_ROOT.find(([pattern]) => pattern.test(change));
    if (root) {
      everySpec(root[1]);
      continue;
    }
    if (change.startsWith("magento/")) {
      if (change.endsWith(".md")) continue;
      for (const { spec } of closures)
        if (projectsOf(spec).includes("magento")) add(spec, "magento/", ["magento"]);
      continue;
    }
    if (!change.startsWith("storefront/")) continue;
    const file = change.slice("storefront/".length);
    const rule = EVERY_SPEC.find(([pattern]) => pattern.test(file));
    if (rule) {
      everySpec(`${rule[1]} (${file})`);
      continue;
    }
    if (harness.has(file)) {
      everySpec(`the browser-test harness (${file})`);
      continue;
    }
    if (proxy.has(file)) {
      everySpec(`the proxy's imports (${file})`);
      continue;
    }
    const recording = file.match(/^tests\/fixtures\/origin\/([^/]+)\//);
    if (recording) {
      const operation = new RegExp(`\\b(query|mutation)\\s+${recording[1]}\\b`);
      const senders = [...graph.text].filter(
        ([source, text]) => !GENERATED.test(source) && operation.test(text),
      );
      const why = `recording ${recording[1]}`;
      if (!senders.length) everySpec(`${why} (no file names its operation)`, ["fixture-origin"]);
      for (const [source] of senders)
        if (proxy.has(source)) everySpec(`${why} (the proxy's ${source})`, ["fixture-origin"]);
        else reach(source, `${why} (${source})`, ["fixture-origin"]);
      continue;
    }
    reach(file);
  }
  return {
    every: [...new Set(every)],
    specs: [...selected.values()]
      .filter((entry) => entry.projects.size)
      .map((entry) => ({ ...entry, projects: [...entry.projects] }))
      .sort((a, b) => a.spec.localeCompare(b.spec)),
  };
}

/** The specs of one project, and a line for the check table. */
export function forProject(targets, project) {
  const specs = targets.specs.filter((entry) => entry.projects.includes(project));
  const first = specs[0];
  const why = first
    ? `${specs.length} spec${specs.length === 1 ? "" : "s"} (${first.spec.replace(/^tests\/e2e\//, "")}: ${first.why[0]}${specs.length > 1 ? `; +${specs.length - 1} more` : ""})`
    : "";
  return { specs: specs.map((entry) => entry.spec), why };
}
