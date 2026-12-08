import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MAX_TAGS_PER_ENTRY } from "@/lib/cache/tag-names";

import {
  MAX_TAGS_PER_SHELL,
  REQUIRED_ROUTES,
  checkShells,
  readShells,
} from "../../scripts/check-shell-tags.mjs";

const SCRIPT = fileURLToPath(new URL("../../scripts/check-shell-tags.mjs", import.meta.url));

// The soft tags Next.js puts on a page of the source route, as the build writes them.
function softTags(sourceRoute: string, url: string) {
  const segments = sourceRoute.split("/").filter(Boolean).slice(0, -1);
  const layouts = ["_N_T_/layout"];
  for (let i = 1; i <= segments.length; i++) {
    layouts.push(`_N_T_/${segments.slice(0, i).join("/")}/layout`);
  }
  return [...layouts, `_N_T_${sourceRoute}`, `_N_T_${url}`];
}

function productTags(count: number) {
  return Array.from({ length: count }, (_, i) => `cat_p_${i + 1}`);
}

describe("scripts/check-shell-tags.mjs (spec 01, section 4; #157)", () => {
  let dist: string;

  // Writes `<dist>/server/app/<url>.meta` as `next build` does for a prerendered route.
  function writeShell(url: string, sourceRoute: string, extraTags: string[], owner = true) {
    const file = path.join(dist, "server/app", `${url.slice(1)}.meta`);
    mkdirSync(path.dirname(file), { recursive: true });
    const tags = [...softTags(sourceRoute, url), "config:default", "magento:all", ...extraTags];
    writeFileSync(
      file,
      JSON.stringify({
        status: 200,
        headers: { "x-nextjs-prerender": "1", "x-next-cache-tags": tags.join(",") },
        ...(owner ? { routeCache: { owner: { kind: "APP_PAGE", sourceRoute } } } : {}),
      }),
    );
    return tags;
  }

  // One concrete shell of every required route kind, each well within the limit.
  function writeEveryRouteKind() {
    writeShell("/default", REQUIRED_ROUTES.home, []);
    writeShell("/default/x-category/MjA", REQUIRED_ROUTES.category, ["cat_c_20", "cat_c"]);
    writeShell("/default/x-product/arc-earrings", REQUIRED_ROUTES.product, ["cat_p_7", "cat_p"]);
    writeShell("/default/search", REQUIRED_ROUTES.search, []);
    writeShell("/default/x-cms/about-us", REQUIRED_ROUTES.cms, ["cms_p"]);
    writeShell("/_not-found", REQUIRED_ROUTES.notFound, ["nav:default", "config:default"]);
  }

  function errors() {
    const read = readShells(dist);
    return [...read.errors, ...checkShells(read.shells)];
  }

  beforeEach(() => {
    dist = mkdtempSync(path.join(tmpdir(), "shell-tags-"));
  });

  afterEach(() => {
    rmSync(dist, { recursive: true, force: true });
  });

  it("uses Vercel's limit, the same as the per-entry check", () => {
    expect(MAX_TAGS_PER_SHELL).toBe(128);
    expect(MAX_TAGS_PER_SHELL).toBe(MAX_TAGS_PER_ENTRY);
  });

  it("passes a build whose shells all stay within 128 tags", () => {
    writeEveryRouteKind();
    expect(errors()).toEqual([]);
  });

  it("fails a shell above 128 tags and passes one at exactly 128", () => {
    writeEveryRouteKind();
    const base = writeShell("/default/x-cms/at-limit", REQUIRED_ROUTES.cms, []).length;
    writeShell("/default/x-cms/at-limit", REQUIRED_ROUTES.cms, productTags(128 - base));
    writeShell("/default/x-cms/over-limit", REQUIRED_ROUTES.cms, productTags(129 - base));
    expect(errors()).toEqual([
      `/default/x-cms/over-limit (${REQUIRED_ROUTES.cms}): 129 cache tags on its static shell, above 128`,
    ]);
  });

  it("counts distinct tags, Next.js's own path tags included", () => {
    writeEveryRouteKind();
    const tags = writeShell("/default", REQUIRED_ROUTES.home, productTags(150));
    const home = readShells(dist).shells.find((shell) => shell.path === "/default");
    expect(home?.tags).toHaveLength(tags.length);
    expect(home?.tags.filter((tag) => tag.startsWith("_N_T_"))).toHaveLength(5);

    // The same 128 tags written twice are 128.
    const file = path.join(dist, "server/app/default.meta");
    const soft = softTags(REQUIRED_ROUTES.home, "/default");
    const distinct = [...soft, ...productTags(128 - soft.length)];
    writeFileSync(
      file,
      JSON.stringify({
        headers: { "x-next-cache-tags": [...distinct, ...distinct].join(",") },
        routeCache: { owner: { sourceRoute: REQUIRED_ROUTES.home } },
      }),
    );
    expect(distinct).toHaveLength(128);
    expect(errors()).toEqual([]);
  });

  it("fails when a route kind has only its fallback shell", () => {
    writeEveryRouteKind();
    rmSync(path.join(dist, "server/app/default/x-product"), { recursive: true });
    writeShell("/[store]/x-product/[urlKey]", REQUIRED_ROUTES.product, []);
    expect(errors()).toEqual([
      `no prerendered shell of a product page (${REQUIRED_ROUTES.product}) in the build output`,
    ]);
  });

  it("reads the source route from the leaf path tag when the .meta has no route-cache owner", () => {
    writeShell("/default/search", REQUIRED_ROUTES.search, [], false);
    expect(readShells(dist).shells[0]?.sourceRoute).toBe(REQUIRED_ROUTES.search);
  });

  it("fails on a .meta it cannot read and on a missing build", () => {
    writeEveryRouteKind();
    writeFileSync(path.join(dist, "server/app/broken.meta"), "{");
    expect(errors()).toEqual([expect.stringMatching(/^broken\.meta: not readable as JSON/)]);
    expect(readShells(path.join(dist, "missing")).errors).toEqual([
      expect.stringContaining("does not exist; run next build first"),
    ]);
  });

  it("exits 1 from the command line for a shell above the limit, 0 otherwise", () => {
    writeEveryRouteKind();
    const run = () => spawnSync(process.execPath, [SCRIPT, dist], { encoding: "utf8" });
    expect(run().status).toBe(0);
    writeShell("/default", REQUIRED_ROUTES.home, productTags(130));
    const failed = run();
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain("/default (/[store]/(shop)/page):");
    expect(failed.stderr).toContain("above 128");
  });
});
