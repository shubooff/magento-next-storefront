import * as cache from "next/cache";
import { cacheLife } from "next/cache";
import * as tags from "@/lib/cache/tags";
import { tagProduct } from "@/lib/cache/tags";
import type { StoreContext } from "@/lib/store/request";
import type { ProductSort } from "./types";
import { fetchProduct } from "./operations";

export async function getProduct(store: StoreContext, sku: string, sort: ProductSort, skus: readonly string[] = []) {
  "use cache: remote";
  cacheLife("catalog");
  tagProduct(store, sku);
  return { product: await fetchProduct(sku), sort, skus };
}

export async function getProductBySku(store: StoreContext, sku: string) {
  "use cache: remote";
  cache.cacheLife("catalog");
  tags.tagProduct(store, sku);
  return fetchProduct(sku);
}

export type CachedProduct = Awaited<ReturnType<typeof getProduct>>;
