import { beforeEach, describe, expect, it, vi } from "vitest";

import { orNotFound, PLACEHOLDER_PARAM } from "@/components/shell/static-params";
import { fetchCategoryListing, fetchProduct, fetchProductPrices } from "@/lib/catalog/operations";
import { fetchCmsPage } from "@/lib/cms/operations";
import { isNotFoundError, NotFoundError } from "@/lib/magento/not-found";
import { storeFromCode } from "@/lib/store/request";

const magento = vi.hoisted(() => vi.fn());
vi.mock("@/lib/magento/magento", () => ({ magento }));

const store = () => storeFromCode("default");

function answer(data: unknown) {
  magento.mockResolvedValueOnce({ data, errors: [] });
}

beforeEach(() => {
  magento.mockReset();
  vi.stubEnv("STORE_CURRENCY", "USD");
  vi.stubEnv("MAGENTO_MEDIA_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("STOREFRONT_ORIGIN", "http://shop.test:3000");
});

describe("NotFoundError", () => {
  it("is recognised by its digest, which survives a cache scope", () => {
    const error = new NotFoundError("missing");
    expect(isNotFoundError(error)).toBe(true);
    expect(isNotFoundError({ digest: error.digest })).toBe(true);
    expect(isNotFoundError(new Error("other"))).toBe(false);
    expect(isNotFoundError({ digest: "MAGENTO_UNAVAILABLE;x" })).toBe(false);
    expect(isNotFoundError(null)).toBe(false);
  });
});

describe("orNotFound", () => {
  const notFoundDigest = expect.objectContaining({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });

  it("renders not-found for the placeholder without reading", async () => {
    const read = vi.fn();
    await expect(orNotFound(PLACEHOLDER_PARAM, read)).rejects.toEqual(notFoundDigest);
    expect(read).not.toHaveBeenCalled();
  });

  it("turns a NotFoundError into not-found and passes other errors on", async () => {
    await expect(
      orNotFound("key", () => Promise.reject(new NotFoundError("missing"))),
    ).rejects.toEqual(notFoundDigest);
    const other = new Error("down");
    await expect(orNotFound("key", () => Promise.reject(other))).rejects.toBe(other);
    await expect(orNotFound("key", async () => 42)).resolves.toBe(42);
  });
});

describe("catalogue and CMS reads", () => {
  it("throws NotFoundError for an unknown product, category or CMS page", async () => {
    answer({ products: { items: [] } });
    await expect(fetchProduct(store(), "nope")).rejects.toBeInstanceOf(NotFoundError);
    answer({ categories: { items: [] }, products: { total_count: 0, items: [] } });
    await expect(fetchCategoryListing(store(), "OTk5")).rejects.toBeInstanceOf(NotFoundError);
    answer({ cmsPage: null });
    await expect(fetchCmsPage(store(), "nope")).rejects.toBeInstanceOf(NotFoundError);
  });

  // As the editor's document reads them (#365), so the canvas and the shop agree on what is empty.
  it("trims a page's heading and description, and takes white space alone as none", async () => {
    const page = { page_id: 3, identifier: "linen", title: "Linen", meta_title: null };
    answer({
      cmsPage: { ...page, content_heading: " Linen ", meta_description: "\n Washed soft. " },
    });
    expect(await fetchCmsPage(store(), "linen")).toMatchObject({
      heading: "Linen",
      description: "Washed soft.",
    });
    answer({ cmsPage: { ...page, content_heading: " ", meta_description: "\n" } });
    expect(await fetchCmsPage(store(), "linen")).toMatchObject({
      heading: null,
      description: null,
    });
  });

  it("maps a product's base image, with its name as alt text when the label is empty", async () => {
    const url =
      "http://api.shop.test:8180/media/catalog/product/cache/0c40cc075c35680261029fa6d255feee/p/-/front.png";
    const item = {
      uid: "MQ==",
      sku: "W-DRS-01",
      name: "Linen Wrap Dress",
      url_key: "linen-wrap-dress",
    };
    answer({ products: { items: [{ ...item, image: { url, label: "Sand, front" } }] } });
    expect((await fetchProduct(store(), "linen-wrap-dress")).image).toEqual({
      url,
      label: "Sand, front",
    });
    answer({ products: { items: [{ ...item, image: { url, label: "" } }] } });
    expect((await fetchProduct(store(), "linen-wrap-dress")).image?.label).toBe("Linen Wrap Dress");
    answer({ products: { items: [{ ...item, image: null }] } });
    expect((await fetchProduct(store(), "linen-wrap-dress")).image).toBeNull();
  });

  it("reads a category's listing by GET and sanitises its description", async () => {
    answer({
      categories: {
        items: [
          {
            uid: "NQ==",
            name: "Dresses",
            url_path: "women/clothing/dresses",
            description: '<p onclick="x()">Summer <script>alert(1)</script>dresses</p>',
            breadcrumbs: [
              { category_uid: "Mw==", category_name: "Women", category_url_path: "women" },
            ],
          },
        ],
      },
      products: { total_count: 0, items: [] },
    });
    const category = await fetchCategoryListing(store(), "NQ==");
    expect(category).toMatchObject({
      uid: "NQ==",
      name: "Dresses",
      path: "/women/clothing/dresses",
      breadcrumbs: [{ uid: "Mw==", name: "Women", path: "/women" }],
      listing: { totalCount: 0, products: [] },
    });
    expect(category.description).toBe("<p>Summer dresses</p>");
    expect(category.cmsBlock).toBeNull();
    expect(magento.mock.calls[0]?.[1]).toEqual({ uid: "NQ==", pageSize: 24 });
    expect(magento.mock.calls[0]?.[2]).toMatchObject({ method: "GET" });
  });

  // A category's CMS block is its `landing_page` ID, read apart by `getCmsBlock`: core's `cms_block`
  // field answers a disabled or missing block with an error that would fail the listing (#278).
  it.each([
    ["PRODUCTS_AND_PAGE", 7, "7"],
    ["PAGE", 7, "7"],
    ["PRODUCTS", 7, null],
    ["PRODUCTS_AND_PAGE", null, null],
  ])("reads a %s category's block %j as %j", async (display_mode, landing_page, cmsBlock) => {
    answer({
      categories: {
        items: [
          {
            uid: "NQ==",
            name: "Sale",
            url_path: "sale",
            display_mode,
            landing_page,
            breadcrumbs: [],
          },
        ],
      },
      products: { total_count: 0, items: [] },
    });
    expect((await fetchCategoryListing(store(), "NQ==")).cmsBlock).toBe(cmsBlock);
  });

  it("reads product prices by POST", async () => {
    answer({
      products: {
        items: [
          {
            uid: "MQ==",
            sku: "W-DRS-01",
            price_range: {
              minimum_price: { regular_price: { value: 129 }, final_price: { value: 119 } },
              maximum_price: { final_price: { value: 149 } },
            },
          },
        ],
      },
    });
    await expect(fetchProductPrices(store(), "W-DRS-01")).resolves.toEqual({
      uid: "MQ==",
      minimum: 119,
      regular: 129,
      maximum: 149,
      tiers: [],
      variants: [],
      children: [],
      options: [],
    });
    expect(magento.mock.calls[0]?.[2]).toMatchObject({ method: "POST" });
  });
});
