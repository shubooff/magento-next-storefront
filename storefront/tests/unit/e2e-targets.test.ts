import { describe, expect, it } from "vitest";

import { importGraph } from "../../scripts/design/targets.mjs";
import {
  e2eTargets,
  forProject,
  pathEntries,
  routeKinds,
  specFiles,
} from "../../scripts/e2e-targets.mjs";

// scripts/e2e-targets.mjs (D-104): which browser-test specs a diff selects, per Playwright project,
// on the app's real import graph and the fixture origin's Route recordings.

const graph = importGraph();
const ALL = specFiles(graph) as string[];
const short = (spec: string) => spec.replace(/^tests\/e2e\//, "");

function select(changes: string[]) {
  const targets = e2eTargets(changes, { graph });
  return {
    specs: targets.specs.map((entry: { spec: string }) => short(entry.spec)) as string[],
    fixtures: forProject(targets, "fixture-origin").specs.map(short) as string[],
    magento: forProject(targets, "magento").specs.map(short) as string[],
  };
}

describe("e2e targets", () => {
  it("selects nothing for docs, unit tests, the design harness and generated types", () => {
    for (const file of [
      "docs/STATUS.md",
      "storefront/CLAUDE.md",
      "storefront/tests/unit/env.test.ts",
      "storefront/tests/design/boards.spec.ts",
      "storefront/lib/graphql/graphql.ts",
      "storefront/design/manifest.ts",
      "magento/README.md",
    ])
      expect(select([file]).specs, file).toEqual([]);
  });

  it("selects every spec for dependencies, configuration, the proxy and the fixture origin", () => {
    for (const file of [
      "storefront/pnpm-lock.yaml",
      "storefront/next.config.ts",
      "storefront/proxy.ts",
      "storefront/playwright.config.ts",
      "storefront/scripts/e2e.mjs",
      "storefront/tests/fixtures/server.mjs",
      "package.json",
    ])
      expect(select([file]).specs.length, file).toBe(ALL.length);
  });

  it("selects the category specs for a listing component, not the editor's or the product page's", () => {
    const { specs } = select(["storefront/components/listing/filter-drawer.tsx"]);
    expect(specs).toEqual(
      expect.arrayContaining(["listing-canvas.spec.ts", "category-refine.spec.ts"]),
    );
    expect(specs).not.toContain("editor-shell.spec.ts");
    expect(specs).not.toContain("product.spec.ts");
    expect(specs).not.toContain("header.spec.ts");
    expect(specs.length).toBeLessThan(ALL.length / 2);
  });

  it("selects the editor's specs for an editor component, not the listing's", () => {
    const { specs } = select(["storefront/components/editor/editor-tree.ts"]);
    expect(specs).toEqual(
      expect.arrayContaining(["editor-shell.spec.ts", "editor-blocks.spec.ts"]),
    );
    expect(specs).not.toContain("listing-canvas.spec.ts");
  });

  it("selects every page's specs for the cart summary the browser reads (D-112)", () => {
    const { specs } = select(["storefront/lib/cart/summary.ts"]);
    expect(specs).toEqual(
      expect.arrayContaining(["header.spec.ts", "listing-canvas.spec.ts", "product.spec.ts"]),
    );
  });

  it("selects every spec for the proxy's run-time imports, and every fixture-origin spec for a Route recording", () => {
    // resolveRoute runs in the proxy for every request: product, CMS, 404 and routing specs too.
    for (const file of [
      "storefront/lib/catalog/request.ts",
      "storefront/lib/session/request.ts",
      "storefront/lib/store/request.ts",
      "storefront/lib/magento/magento.ts",
    ]) {
      const { specs } = select([file]);
      expect(specs.length, file).toBe(ALL.length);
      expect(specs, file).toEqual(
        expect.arrayContaining(["product.spec.ts", "cms-page.spec.ts", "magento/routing.spec.ts"]),
      );
    }
    const route = select(["storefront/tests/fixtures/origin/Route/abc.json"]);
    expect(route.magento).toEqual([]);
    expect(route.fixtures).toEqual(ALL.map(short).filter((spec) => !spec.startsWith("magento/")));
  });

  it("selects the editor's specs for the root layout and the global error boundary", () => {
    for (const file of ["storefront/app/[store]/layout.tsx", "storefront/app/global-error.tsx"])
      expect(select([file]).specs, file).toEqual(
        expect.arrayContaining(["editor-shell.spec.ts", "editor-blocks.spec.ts"]),
      );
    expect(
      pathEntries("/editor/page/home", {
        kinds: new Map(),
        routeHandlers: [],
        editorPages: new Set<string>(),
      }),
    ).toEqual(["app/[store]/layout.tsx", "app/global-error.tsx", "dir:app/[store]/(editor)"]);
  });

  it("selects a route handler's specs through the paths they name", () => {
    expect(select(["storefront/app/sitemap.xml/route.ts"]).specs).toEqual(
      expect.arrayContaining(["sitemap.spec.ts"]),
    );
    expect(select(["storefront/app/sitemap.xml/route.ts"]).specs).not.toContain("header.spec.ts");
  });

  it("selects every spec for a handler the proxy rewrites to, and only the naming specs for one it matches", () => {
    // unavailable-page is named only by proxy.ts, which rewrites any request there on an outage.
    expect(select(["storefront/app/[store]/(shop)/unavailable-page/route.ts"]).specs.length).toBe(
      ALL.length,
    );
    const enter = select(["storefront/app/[store]/(editor)/editor/enter/route.ts"]).specs;
    expect(enter).toContain("editor-entry.spec.ts");
    expect(enter).not.toContain("listing-canvas.spec.ts");
  });

  it("selects a changed spec alone, in the projects that run it", () => {
    expect(select(["storefront/tests/e2e/header.spec.ts"])).toEqual({
      specs: ["header.spec.ts"],
      fixtures: ["header.spec.ts"],
      magento: ["header.spec.ts"],
    });
    expect(select(["storefront/tests/e2e/magento/routing.spec.ts"]).fixtures).toEqual([]);
  });

  it("selects the local-Magento specs for Magento's code, and the fixture-origin specs for a recording", () => {
    const magento = select(["magento/app/code/Shubo/Content/Model/Tree.php"]);
    expect(magento.fixtures).toEqual([]);
    expect(magento.magento.length).toBeGreaterThan(0);
    const recording = select(["storefront/tests/fixtures/origin/CategoryProducts/abc.json"]);
    expect(recording.magento).toEqual([]);
    expect(recording.fixtures).toContain("listing-canvas.spec.ts");
  });

  it("places paths by the Route recordings, and an unknown path as every kind", () => {
    const kinds = routeKinds();
    expect(kinds.get("linen-wrap-dress")).toBe("product");
    expect(kinds.get("women/clothing")).toBe("category");
    const options = { kinds, routeHandlers: [], editorPages: new Set<string>() };
    expect(pathEntries("/linen-wrap-dress", options)).toContain("dir:app/[store]/(shop)/x-product");
    expect(pathEntries("/linen-wrap-dress", options)).not.toContain(
      "dir:app/[store]/(shop)/x-category",
    );
    expect(pathEntries("/", { ...options, dynamic: true })).toEqual(
      expect.arrayContaining([
        "dir:app/[store]/(shop)/x-category",
        "dir:app/[store]/(shop)/x-product",
      ]),
    );
    expect(pathEntries("/rest/V1/shubo-e2e/products", options)).toEqual([]);
    expect(pathEntries("/&", options)).toEqual([]);
  });
});
