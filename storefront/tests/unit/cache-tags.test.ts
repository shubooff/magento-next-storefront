import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_TAGS_PER_ENTRY } from "@/lib/cache/tag-names";
import * as helpersModule from "@/lib/cache/tags";
import {
  TAG_BUDGET,
  tagAllCategories,
  tagAllCmsPages,
  tagAllProducts,
  tagCategories,
  tagCategory,
  tagCategoryListing,
  tagCmsBlock,
  tagCmsPage,
  tagConfig,
  tagNav,
  tagProduct,
  tagProducts,
  tagSkus,
} from "@/lib/cache/tags";
import { storeFromCode } from "@/lib/store/request";

const cacheTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ cacheTag }));

const uid = (id: number) => btoa(String(id));
const products = (count: number) => Array.from({ length: count }, (_, i) => ({ uid: uid(i + 1) }));

/** Every tag applied since the last reset, in order. */
function applied(): string[] {
  return cacheTag.mock.calls.flat();
}

let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  cacheTag.mockClear();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("product helpers", () => {
  it("tagProduct applies the product, bare cat_p and magento:all in one call", () => {
    tagProduct({ uid: uid(42) });
    expect(cacheTag).toHaveBeenCalledTimes(1);
    expect(applied()).toEqual(["cat_p_42", "cat_p", "magento:all"]);
  });

  it("tagProducts applies each distinct product once", () => {
    tagProducts([{ uid: uid(1) }, { uid: uid(2) }, { uid: uid(1) }]);
    expect(applied()).toEqual(["cat_p_1", "cat_p_2", "cat_p", "magento:all"]);
  });

  it("tagProducts with no products still applies cat_p and magento:all", () => {
    tagProducts([]);
    expect(applied()).toEqual(["cat_p", "magento:all"]);
  });

  it("drops a product whose uid is not a numeric ID, and warns", () => {
    tagProducts([{ uid: uid(1) }, { uid: btoa("configurable/93/53") }]);
    expect(applied()).toEqual(["cat_p_1", "cat_p", "magento:all"]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("not a numeric ID"),
      expect.objectContaining({ helper: "tagProducts" }),
    );
  });

  it("tagSkus applies each SKU with bare cat_p and magento:all", () => {
    tagSkus(["SH-1", "SH-2", "sh-1 "]);
    expect(applied()).toEqual(["sku:sh-1", "sku:sh-2", "cat_p", "magento:all"]);
  });

  it("tagSkus drops a SKU that cannot be a tag and keeps bare cat_p", () => {
    tagSkus(["A,B", "SH-1"]);
    expect(applied()).toEqual(["sku:sh-1", "cat_p", "magento:all"]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("cannot be a tag"),
      expect.objectContaining({ sku: "A,B" }),
    );
  });
});

describe("tagProducts with SKUs (#138)", () => {
  it("applies the products and the SKUs in one call", () => {
    tagProducts([{ uid: uid(1) }], ["SH-1", "SH-2"]);
    expect(cacheTag).toHaveBeenCalledTimes(1);
    expect(applied()).toEqual(["cat_p_1", "sku:sh-1", "sku:sh-2", "cat_p", "magento:all"]);
  });

  it("drops a SKU containing a comma, keeps bare cat_p, and warns", () => {
    tagProducts([{ uid: uid(1) }], ["A,B"]);
    expect(applied()).toEqual(["cat_p_1", "cat_p", "magento:all"]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("cannot be a tag"),
      expect.objectContaining({ helper: "tagProducts", sku: "A,B" }),
    );
  });

  it("counts both lists against one budget", () => {
    const skus = (count: number) => Array.from({ length: count }, (_, i) => `SKU-${i}`);
    tagProducts(products(49), skus(49));
    expect(applied()).toHaveLength(TAG_BUDGET);
    cacheTag.mockClear();
    tagProducts(products(49), skus(50));
    expect(applied()).toEqual(["cat_p", "magento:all"]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("tagProducts would put 101 tags"),
      expect.anything(),
    );
  });
});

describe("the overflow fallback", () => {
  it("keeps per-product tags while the call stays within the budget", () => {
    tagProducts(products(TAG_BUDGET - 2));
    expect(applied()).toHaveLength(TAG_BUDGET);
    expect(applied()).toContain(`cat_p_${TAG_BUDGET - 2}`);
    expect(warn).not.toHaveBeenCalled();
  });

  it("collapses tagProducts to bare cat_p and magento:all above the budget, and logs", () => {
    tagProducts(products(TAG_BUDGET - 1));
    expect(applied()).toEqual(["cat_p", "magento:all"]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("tagProducts would put 101 tags"),
      expect.objectContaining({ helper: "tagProducts", tags: 101, budget: TAG_BUDGET }),
    );
  });

  it("counts distinct tags, so duplicates do not trigger it", () => {
    tagProducts([...products(60), ...products(60)]);
    expect(applied()).toHaveLength(62);
    expect(warn).not.toHaveBeenCalled();
  });

  it("collapses tagSkus to bare cat_p above the budget", () => {
    tagSkus(Array.from({ length: 200 }, (_, i) => `SKU-${i}`));
    expect(applied()).toEqual(["cat_p", "magento:all"]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("tagSkus would put 202 tags"),
      expect.anything(),
    );
  });

  it("leaves the category tags of the same entry in place", () => {
    tagCategory({ uid: uid(7) });
    tagCategoryListing({ uid: uid(7) });
    tagProducts(products(500));
    expect(new Set(applied())).toEqual(
      new Set(["cat_c_7", "cat_c_p_7", "cat_c", "cat_p", "magento:all"]),
    );
  });

  it("keeps a full listing of 48 products with its category tags under Vercel's limit", () => {
    tagCategory({ uid: uid(7) });
    tagCategoryListing({ uid: uid(7) });
    tagProducts(products(48));
    const distinct = new Set(applied());
    expect(distinct.size).toBe(48 + 5);
    expect(distinct.size).toBeLessThanOrEqual(MAX_TAGS_PER_ENTRY);
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns loudly in local development", () => {
    vi.stubEnv("VERCEL_TARGET_ENV", "");
    vi.stubEnv("CI", "");
    tagProducts(products(200));
    expect(error).toHaveBeenCalledWith(expect.stringContaining("CACHE TAGS"), expect.anything());
  });

  it("only logs, without the loud warning, on Vercel", () => {
    vi.stubEnv("VERCEL_TARGET_ENV", "production");
    tagProducts(products(200));
    expect(warn).toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});

describe("category helpers", () => {
  it("tagCategory applies the category, bare cat_c and magento:all", () => {
    tagCategory({ uid: uid(7) });
    expect(applied()).toEqual(["cat_c_7", "cat_c", "magento:all"]);
  });

  it("tagCategoryListing applies cat_c_p_<id>, bare cat_c and magento:all", () => {
    tagCategoryListing({ uid: uid(12) });
    expect(applied()).toEqual(["cat_c_p_12", "cat_c", "magento:all"]);
  });

  it("tagCategories applies each distinct category once, bare cat_c and magento:all", () => {
    tagCategories([{ uid: uid(3) }, { uid: uid(4) }, { uid: uid(3) }]);
    expect(cacheTag).toHaveBeenCalledTimes(1);
    expect(applied()).toEqual(["cat_c_3", "cat_c_4", "cat_c", "magento:all"]);
  });

  it("drops an invalid uid and keeps the bare tag", () => {
    tagCategory({ uid: "not-a-uid" });
    expect(applied()).toEqual(["cat_c", "magento:all"]);
    expect(warn).toHaveBeenCalled();
  });
});

describe("bare helpers", () => {
  it("tagAllProducts", () => {
    tagAllProducts();
    expect(applied()).toEqual(["cat_p", "magento:all"]);
  });

  it("tagAllCategories", () => {
    tagAllCategories();
    expect(applied()).toEqual(["cat_c", "magento:all"]);
  });

  it("tagAllCmsPages", () => {
    tagAllCmsPages();
    expect(applied()).toEqual(["cms_p", "magento:all"]);
  });
});

describe("CMS helpers", () => {
  it("tagCmsPage applies the page ID when there is one", () => {
    tagCmsPage({ id: 3 });
    expect(applied()).toEqual(["cms_p_3", "cms_p", "magento:all"]);
  });

  it("tagCmsPage without an ID applies only bare cms_p and magento:all", () => {
    tagCmsPage({});
    tagCmsPage({ id: null });
    expect(applied()).toEqual(["cms_p", "magento:all", "cms_p", "magento:all"]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("tagCmsPage warns on an invalid ID", () => {
    tagCmsPage({ id: 0 });
    expect(applied()).toEqual(["cms_p", "magento:all"]);
    expect(warn).toHaveBeenCalled();
  });

  it("tagCmsBlock applies the ID and the identifier", () => {
    tagCmsBlock({ id: 5, identifier: "Footer-Links" });
    expect(applied()).toEqual(["cms_b_5", "cms_b_footer-links", "cms_b", "magento:all"]);
  });

  it("tagCmsBlock without an ID applies the identifier", () => {
    tagCmsBlock({ identifier: "footer-links" });
    expect(applied()).toEqual(["cms_b_footer-links", "cms_b", "magento:all"]);
  });

  it("tagCmsBlock drops an identifier that cannot be a tag", () => {
    tagCmsBlock({ id: 5, identifier: "a,b" });
    expect(applied()).toEqual(["cms_b_5", "cms_b", "magento:all"]);
    expect(warn).toHaveBeenCalled();
  });
});

describe("warnings", () => {
  it("never throw, even when the deployment cannot be read", () => {
    vi.stubEnv("VERCEL_TARGET_ENV", "unknown");
    expect(() => tagProducts([{ uid: "not-a-uid" }])).not.toThrow();
    expect(applied()).toEqual(["cat_p", "magento:all"]);
    expect(warn).toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});

describe("store helpers", () => {
  it("tagConfig applies config:<store> and magento:all", () => {
    tagConfig(storeFromCode("default"));
    expect(applied()).toEqual(["config:default", "magento:all"]);
  });

  it("tagNav applies nav:<store> and magento:all", () => {
    tagNav(storeFromCode("default"));
    expect(applied()).toEqual(["nav:default", "magento:all"]);
  });
});

describe("every helper", () => {
  const store = storeFromCode("default");
  const helpers: Array<[string, () => void]> = [
    ["tagProduct", () => tagProduct({ uid: uid(1) })],
    ["tagProducts", () => tagProducts(products(3))],
    ["tagSkus", () => tagSkus(["SH-1"])],
    ["tagCategory", () => tagCategory({ uid: uid(1) })],
    ["tagCategoryListing", () => tagCategoryListing({ uid: uid(1) })],
    ["tagAllProducts", tagAllProducts],
    ["tagAllCategories", tagAllCategories],
    ["tagAllCmsPages", tagAllCmsPages],
    ["tagCmsPage", () => tagCmsPage({ id: 1 })],
    ["tagCmsBlock", () => tagCmsBlock({ identifier: "x" })],
    ["tagConfig", () => tagConfig(store)],
    ["tagNav", () => tagNav(store)],
  ];

  it.each(helpers)("%s calls cacheTag once, with magento:all and no duplicate", (_, helper) => {
    helper();
    expect(cacheTag).toHaveBeenCalledTimes(1);
    const tags = applied();
    expect(tags).toContain("magento:all");
    expect(new Set(tags).size).toBe(tags.length);
  });
});

describe("the per-entry budget of scripts/check-rules.mjs (spec 00, rule 4)", () => {
  // The most tags one call of each helper adds, magento:all included, as the script counts them.
  const script = readFileSync(
    fileURLToPath(new URL("../../scripts/check-rules.mjs", import.meta.url)),
    "utf8",
  );
  const table = /const TAG_HELPERS = new Map\(\[([\s\S]*?)\]\);/.exec(script);
  const counted = new Map(
    [...(table?.[1] ?? "").matchAll(/\["(\w+)", (\w+|\d+)\]/g)].map(([, name, max]) => [
      name,
      max === "TAG_BUDGET" ? TAG_BUDGET : Number(max),
    ]),
  );
  const store = storeFromCode("default");
  const skus = (count: number) => Array.from({ length: count }, (_, i) => `SKU-${i}`);
  // The largest output of each helper: a list helper filled exactly to the budget.
  const worst: Record<string, () => void> = {
    tagProduct: () => tagProduct({ uid: uid(1) }),
    tagProducts: () => tagProducts(products(TAG_BUDGET - 2)),
    tagSkus: () => tagSkus(skus(TAG_BUDGET - 2)),
    tagCategory: () => tagCategory({ uid: uid(1) }),
    tagCategories: () => tagCategories(products(TAG_BUDGET - 2)),
    tagCategoryListing: () => tagCategoryListing({ uid: uid(1) }),
    tagAllProducts,
    tagAllCategories,
    tagAllCmsPages,
    tagCmsPage: () => tagCmsPage({ id: 1 }),
    tagCmsBlock: () => tagCmsBlock({ identifier: "x", id: 1 }),
    tagConfig: () => tagConfig(store),
    tagNav: () => tagNav(store),
  };

  it("lists every exported helper", () => {
    const exported = Object.keys(helpersModule).filter((name) => /^tag[A-Z]/.test(name));
    expect([...counted.keys()].sort()).toEqual(exported.sort());
    expect(Object.keys(worst).sort()).toEqual(exported.sort());
  });

  it.each(Object.entries(worst))("counts %s at its largest output", (name, helper) => {
    helper();
    expect(new Set(applied()).size).toBe(counted.get(name));
    expect(warn).not.toHaveBeenCalled();
  });

  it("uses the same budget and Vercel's limit", () => {
    expect(script).toMatch(new RegExp(`const MAX_TAGS_PER_ENTRY = ${MAX_TAGS_PER_ENTRY};`));
    expect(script).toMatch(new RegExp(`const TAG_BUDGET = ${TAG_BUDGET};`));
  });
});
