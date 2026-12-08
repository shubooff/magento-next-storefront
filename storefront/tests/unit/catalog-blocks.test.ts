import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getBrands,
  getCategoriesByUid,
  getCategoryBlockProducts,
  getProductsBySku,
} from "@/lib/catalog/server";
import { storeFromCode } from "@/lib/store/request";

// The cached reads of the CMS data blocks (spec 04, section 4.4; spec 01, section 4): one entry each,
// one tag helper call for its products and the SKUs it asked for (#138).

const cacheTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ cacheTag, cacheLife: vi.fn() }));
const magento = vi.hoisted(() => vi.fn());
vi.mock("@/lib/magento/magento", () => ({ magento, isTransientMagentoError: () => false }));
vi.mock("@/lib/config/env", () => ({
  env: { magentoMediaOrigin: "https://media.example" },
  currentDeployment: () => "local",
}));

const store = storeFromCode("default");

/** A product as the ProductTile fragment returns it; `uid` is the base64 of `id`. */
function item(sku: string, id: number) {
  return {
    uid: btoa(String(id)),
    sku,
    name: `Name of ${sku}`,
    url_key: sku.toLowerCase(),
    small_image: { url: `https://media.example/media/catalog/product/${id}.jpg`, label: "" },
    price_range: {
      minimum_price: { regular_price: { value: 10 }, final_price: { value: 10 } },
      maximum_price: { final_price: { value: 10 } },
    },
  };
}

beforeEach(() => {
  cacheTag.mockReset();
  magento.mockReset();
});

describe("getProductsBySku", () => {
  it("keeps the block's order, drops SKUs Magento does not return, and tags both lists at once", async () => {
    magento.mockResolvedValueOnce({
      data: { products: { items: [item("B", 2), item("A", 1)] } },
      errors: [],
    });
    const tiles = await getProductsBySku(store, ["A", "missing", "b"]);
    expect(tiles.map((tile) => tile.sku)).toEqual(["A", "B"]);
    expect(magento.mock.calls[0]?.[1]).toEqual({ skus: ["A", "missing", "b"], pageSize: 48 });
    expect(magento.mock.calls[0]?.[2]).toMatchObject({ store, method: "GET" });
    expect(cacheTag.mock.calls).toEqual([
      ["cat_p_1", "cat_p_2", "sku:a", "sku:missing", "sku:b", "cat_p", "magento:all"],
    ]);
  });

  it("asks for at most 48 SKUs and tags no more than it asked for", async () => {
    const skus = Array.from({ length: 50 }, (_, index) => `S-${index}`);
    magento.mockResolvedValueOnce({ data: { products: { items: [] } }, errors: [] });
    expect(await getProductsBySku(store, skus)).toEqual([]);
    const variables = magento.mock.calls[0]?.[1] as { skus: string[] };
    expect(variables.skus).toHaveLength(48);
    expect(cacheTag.mock.calls[0]).toHaveLength(48 + 2);
  });

  it("shows a product once when its SKU is asked for twice", async () => {
    magento.mockResolvedValueOnce({ data: { products: { items: [item("A", 1)] } }, errors: [] });
    expect((await getProductsBySku(store, ["A", "a"])).map((tile) => tile.sku)).toEqual(["A"]);
  });

  it("sends nothing for no SKUs", async () => {
    expect(await getProductsBySku(store, [])).toEqual([]);
    expect(magento).not.toHaveBeenCalled();
  });
});

describe("getCategoryBlockProducts", () => {
  it("reads the category's first products in the block's order, tagged with the category and its listing", async () => {
    magento.mockResolvedValueOnce({
      data: { products: { items: [item("A", 1), item("B", 2)] } },
      errors: [],
    });
    const tiles = await getCategoryBlockProducts(store, "Mzg=", "price-desc", 2);
    expect(tiles.map((tile) => tile.sku)).toEqual(["A", "B"]);
    expect(magento.mock.calls[0]?.[1]).toEqual({
      uid: "Mzg=",
      sort: { price: "DESC" },
      pageSize: 2,
    });
    expect(cacheTag.mock.calls).toEqual([
      ["cat_c_38", "cat_c", "magento:all"],
      ["cat_c_p_38", "cat_c", "magento:all"],
      ["cat_p_1", "cat_p_2", "cat_p", "magento:all"],
    ]);
  });

  it("maps each order to Magento's sort and keeps the count between 1 and 48", async () => {
    for (const [sort, expected] of [
      ["position", { position: "ASC" }],
      ["name", { name: "ASC" }],
      ["price-asc", { price: "ASC" }],
    ] as const) {
      magento.mockResolvedValueOnce({ data: { products: { items: [] } }, errors: [] });
      await getCategoryBlockProducts(store, "Mzg=", sort, 100);
      expect(magento.mock.lastCall?.[1]).toEqual({ uid: "Mzg=", sort: expected, pageSize: 48 });
    }
  });
});

describe("getCategoriesByUid", () => {
  it("keeps the block's order, drops categories Magento does not return, and makes image URLs absolute", async () => {
    magento.mockResolvedValueOnce({
      data: {
        categories: {
          items: [
            {
              uid: "Mzg=",
              name: "Paging",
              url_path: "e2e/paging",
              image: "/media/catalog/category/p.jpg",
            },
            { uid: "Mzc=", name: "Types", url_path: "e2e/types", image: null },
          ],
        },
      },
      errors: [],
    });
    const tiles = await getCategoriesByUid(store, ["Mzc=", "OTk=", "Mzg="]);
    expect(tiles).toEqual([
      { uid: "Mzc=", id: 37, name: "Types", path: "/e2e/types", image: null },
      {
        uid: "Mzg=",
        id: 38,
        name: "Paging",
        path: "/e2e/paging",
        image: { url: "https://media.example/media/catalog/category/p.jpg", label: "Paging" },
      },
    ]);
    expect(cacheTag.mock.calls).toEqual([
      ["cat_c_37", "cat_c_99", "cat_c_38", "cat_c", "magento:all"],
    ]);
  });
});

describe("getBrands", () => {
  it("reads the brand attribute's options in Magento's order, by GET, tagged with the store's config", async () => {
    magento.mockResolvedValueOnce({
      data: {
        customAttributeMetadataV2: {
          items: [
            {
              code: "brand",
              options: [
                { label: "Northlane", value: "56" },
                { label: " ", value: "59" },
                { label: "Atelier Vale", value: "57" },
              ],
            },
          ],
        },
      },
      errors: [],
    });
    expect(await getBrands(store)).toEqual([
      { label: "Northlane", value: "56" },
      { label: "Atelier Vale", value: "57" },
    ]);
    expect(magento.mock.calls[0]?.[1]).toEqual({
      attributes: [{ attribute_code: "brand", entity_type: "catalog_product" }],
    });
    expect(magento.mock.calls[0]?.[2]).toMatchObject({ store, method: "GET" });
    expect(cacheTag.mock.calls).toEqual([["config:default", "magento:all"]]);
  });

  it("is empty for a shop without the attribute", async () => {
    magento.mockResolvedValueOnce({
      data: { customAttributeMetadataV2: { items: [] } },
      errors: [],
    });
    expect(await getBrands(store)).toEqual([]);
  });
});
