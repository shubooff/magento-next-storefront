import { cacheLife } from "next/cache";
import {
  tagCategory,
  tagCategoryListing,
  tagCmsBlock,
  tagConfig,
  tagNav,
  tagProducts,
} from "@/lib/cache/tags";
import { getProduct } from "@/lib/catalog/server";
import type { StoreContext } from "@/lib/store/request";

async function getConfigEntry(store: StoreContext) {
  "use cache: remote";
  cacheLife("config");
  tagConfig(store);
  return store.code;
}

// One list helper with products and SKUs, the fixed helpers and two small nested entries, as the
// script counts them (magento:all once): 2 + 2 + 3 + 1 + 99 + 2 + 1 + 1 = 111 tags at most.
export async function getListing(
  store: StoreContext,
  uid: string,
  uids: readonly string[],
  skus: readonly string[],
) {
  "use cache: remote";
  cacheLife("catalog");
  tagCategory({ uid });
  tagCategoryListing({ uid });
  tagCmsBlock({ identifier: "listing-banner" });
  tagNav(store);
  tagProducts(
    uids.map((value) => ({ uid: value })),
    skus,
  );
  return [await getProduct(store, uid, "name"), await getConfigEntry(store)];
}

async function getRailEntry(store: StoreContext, uids: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  tagCategory({ uid: uids[0] ?? "" });
  return uids;
}

function depth(node: { children?: unknown[] }): number {
  return 1 + Math.max(0, ...(node.children ?? []).map((c) => depth(c as typeof node)));
}

// A loop over a cached call (its iterable runs once), a local helper called once, and a
// recursive plain function that adds no tags (review of #158, comment 5).
export async function getRailOnce(store: StoreContext, uids: readonly string[], skus: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  tagNav(store);
  const tagAll = () => tagProducts([], skus);
  tagAll();
  const out = [];
  for (const uid of await getRailEntry(store, uids)) out.push(uid);
  return [out, depth({})];
}
