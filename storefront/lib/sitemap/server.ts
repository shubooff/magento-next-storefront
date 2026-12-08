import { cacheLife } from "next/cache";

import { tagAllCategories, tagAllCmsPages, tagAllProducts } from "@/lib/cache/tags";
import { NotFoundError } from "@/lib/magento/not-found";
import { fetchStorefrontUrlIds, fetchStorefrontUrls } from "@/lib/sitemap/operations";
import { shardRange, ShardStarts } from "@/lib/sitemap/shards";
import type { SitemapEntry, StorefrontUrl, StorefrontUrlType } from "@/lib/sitemap/types";
import type { StoreContext } from "@/lib/store/request";

/** The cursor each product shard starts after; one element per shard, none when there are no products. */
export async function getProductShardStarts(store: StoreContext): Promise<number[]> {
  "use cache: remote";
  cacheLife("catalog");
  tagAllProducts();
  const starts = new ShardStarts();
  let after = 0;
  for (;;) {
    const page = await fetchStorefrontUrlIds(store, "PRODUCT", after);
    starts.add(page.ids);
    if (!page.hasMore || page.lastId === null) return starts.starts;
    after = page.lastId;
  }
}

/** The URLs of product shard `shard` (1-based); NotFoundError for a shard that does not exist. */
export async function getProductSitemap(
  store: StoreContext,
  shard: number,
): Promise<SitemapEntry[]> {
  "use cache: remote";
  cacheLife("catalog");
  tagAllProducts();
  const range = shardRange(await getProductShardStarts(store), shard);
  if (range === null) throw new NotFoundError(`No product sitemap shard ${shard}`);
  const urls = await walk(store, "PRODUCT", range.after, range.through);
  return urls.map(entry);
}

/** Every category URL of the store. */
export async function getCategorySitemap(store: StoreContext): Promise<SitemapEntry[]> {
  "use cache: remote";
  cacheLife("catalog");
  tagAllCategories();
  const urls = await walk(store, "CATEGORY", 0, null);
  return urls.map(entry);
}

/** The home page, then every other CMS page URL of the store. */
export async function getCmsSitemap(store: StoreContext): Promise<SitemapEntry[]> {
  "use cache: remote";
  cacheLife("catalog");
  tagAllCmsPages();
  const urls = await walk(store, "CMS_PAGE", 0, null);
  const home = urls.find((url) => url.isHome);
  return [
    { path: "", lastmod: home?.lastmod ?? null },
    ...urls.filter((url) => !url.isHome).map(entry),
  ];
}

function entry(url: StorefrontUrl): SitemapEntry {
  return { path: url.path, lastmod: url.lastmod };
}

/** The URLs of a type with IDs after `after`, through `through` (null: to the end), in ID order. */
async function walk(
  store: StoreContext,
  type: StorefrontUrlType,
  after: number,
  through: number | null,
): Promise<StorefrontUrl[]> {
  const urls: StorefrontUrl[] = [];
  let cursor = after;
  for (;;) {
    const page = await fetchStorefrontUrls(store, type, cursor);
    for (const url of page.items) {
      if (through !== null && url.id > through) return urls;
      urls.push(url);
    }
    if (!page.hasMore || page.lastId === null || (through !== null && page.lastId >= through)) {
      return urls;
    }
    cursor = page.lastId;
  }
}
