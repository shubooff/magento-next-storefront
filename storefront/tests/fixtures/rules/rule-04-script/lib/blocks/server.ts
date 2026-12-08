import { cacheLife } from "next/cache";
import * as tags from "@/lib/cache/tags";
import { tagNav, tagProduct } from "@/lib/cache/tags";
import { getRail as getRailThroughBarrel } from "@/lib/rails";
import getRailByDefault from "@/lib/rails/default";
import { getRail } from "@/lib/rails/server";
import type { StoreContext } from "@/lib/store/request";
import { tagEach } from "./tagging";

// Helpers and a cached function passed as values (review of #158, comment 1).
export async function getByValue(store: StoreContext, uids: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  tagNav(store);
  uids.map((uid) => ({ uid })).forEach(tagProduct);
  uids.map((uid) => ({ uid })).forEach(tags.tagProduct);
  return Promise.all([uids].map(getRail.bind(null, store)));
}

// Recursion: each level's entry passes its tags up (comment 2).
export async function getTrail(store: StoreContext, uid: string, depth: number): Promise<string> {
  "use cache: remote";
  cacheLife("catalog");
  tagProduct({ uid });
  return depth > 0 ? getTrail(store, uid, depth - 1) : uid;
}

// The same cached function through a barrel and a default re-export: 1 + 100 + 100 (comment 3).
export async function getBarrels(store: StoreContext, a: readonly string[], b: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  tagNav(store);
  return [await getRailThroughBarrel(store, a), await getRailByDefault(store, b)];
}

// Helpers in a loop inside plain functions, local and imported (comment 4).
export async function getThroughPlain(store: StoreContext, uids: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  function tagAll() {
    for (const uid of uids) tagProduct({ uid });
  }
  tagNav(store);
  tagAll();
  tagEach(uids);
  return store.code;
}
