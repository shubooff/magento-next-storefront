import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkTree, referenceWarnings } from "@/lib/cms/publish-check";
import { ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

// The check before a publish (spec 04, section 6; P3-8): schemas stop it, references Magento does not
// show warn. The lookups are stubbed; the browser tests run them against Magento and the recordings.

const lookups = vi.hoisted(() => ({
  products: vi.fn<(store: unknown, skus: readonly string[]) => Promise<{ sku: string }[]>>(),
  categories: vi.fn<(store: unknown, uids: readonly string[]) => Promise<{ uid: string }[]>>(),
}));
vi.mock("@/lib/cms/operations", () => ({
  fetchProductTilesBySku: lookups.products,
  fetchCategoryTilesByUid: lookups.categories,
}));

const STORE = { code: "default", currency: "USD" } as never;

const tree = (content: unknown[]) => JSON.stringify({ root: { props: {} }, content });

beforeEach(() => {
  lookups.products.mockReset();
  lookups.categories.mockReset();
});

describe("checkTree", () => {
  it("passes the acceptance tree and collects its references", () => {
    const check = checkTree(JSON.stringify(ACCEPTANCE_TREE), 1);
    expect(check.errors).toEqual([]);
    expect([...check.products.keys()]).toContain("E2E-NO-SUCH-SKU");
    expect(check.categories.size).toBeGreaterThan(0);
  });

  it("reports unknown and invalid blocks, also inside a slot", () => {
    const check = checkTree(
      tree([
        { type: "Retired", props: { id: "old" } },
        {
          type: "Columns",
          props: {
            id: "cols",
            layout: "halves",
            first: [{ type: "Hero", props: { id: "inner", title: 1 } }],
            second: [],
            third: [],
          },
        },
      ]),
      1,
    );
    expect(check.errors).toEqual([
      { kind: "unknown", block: "old", type: "Retired" },
      { kind: "invalid", block: "inner", type: "Hero" },
    ]);
  });

  it("reports a draft that is not a tree", () => {
    expect(checkTree("nope", 1).errors).toEqual([{ kind: "unreadable" }]);
  });
});

describe("referenceWarnings", () => {
  const carousel = tree([
    {
      type: "ProductCarousel",
      props: {
        id: "carousel",
        heading: "",
        products: [
          { sku: "A", id: 1, name: "Shown" },
          { sku: "B", id: 2, name: "Disabled" },
        ],
        viewAll: { label: "", link: null },
      },
    },
  ]);

  it("warns for each product Magento does not show, naming the block", async () => {
    lookups.products.mockResolvedValue([{ sku: "A" }]);
    lookups.categories.mockResolvedValue([]);
    const check = checkTree(carousel, 1);
    expect(check.errors).toEqual([]);
    expect(await referenceWarnings(STORE, check)).toEqual([
      {
        kind: "missingProduct",
        block: "carousel",
        type: "ProductCarousel",
        sku: "B",
        name: "Disabled",
      },
    ]);
    expect(lookups.products).toHaveBeenCalledWith(STORE, ["A", "B"]);
    expect(lookups.categories).not.toHaveBeenCalled();
  });

  it("is one 'unchecked' warning when the lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    lookups.products.mockRejectedValue(new Error("down"));
    expect(await referenceWarnings(STORE, checkTree(carousel, 1))).toEqual([{ kind: "unchecked" }]);
  });
});
