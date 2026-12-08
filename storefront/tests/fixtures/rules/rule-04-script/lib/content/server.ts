import { cacheLife } from "next/cache";
import { tagCmsBlock, tagNav, tagProducts, tagSkus } from "@/lib/cache/tags";
import { getRail } from "@/lib/rails/server";
import type { StoreContext } from "@/lib/store/request";

// Two list helpers: up to 199 tags on one entry (#138).
export async function getTwoLists(store: StoreContext, uids: readonly string[], skus: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  tagProducts(uids.map((uid) => ({ uid })));
  tagSkus(skus);
  return store.code;
}

// A helper in a loop and in a callback: no bound.
export async function getBlocks(store: StoreContext, identifiers: readonly string[]) {
  "use cache: remote";
  cacheLife("cms");
  tagNav(store);
  for (const identifier of identifiers) tagCmsBlock({ identifier });
  identifiers.forEach((identifier) => tagCmsBlock({ identifier }));
  return store.code;
}

async function getOwnRail(store: StoreContext, uids: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  tagProducts(uids.map((uid) => ({ uid })));
  return store.code;
}

// Nested cached functions pass their tags up: two rails are up to 199 tags.
export async function getHome(store: StoreContext, a: readonly string[], b: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  tagNav(store);
  return [await getRail(store, a), await getOwnRail(store, b)];
}

// A cached function called in a loop: no bound.
export async function getRails(store: StoreContext, lists: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  tagNav(store);
  const out = [];
  for (const list of lists) out.push(await getRail(store, list.split(" ")));
  return out;
}
