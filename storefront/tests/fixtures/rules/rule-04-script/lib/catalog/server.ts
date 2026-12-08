import { cacheLife } from "next/cache";
import { tagCategory } from "@/lib/cache/tags";
import type { StoreContext } from "@/lib/store/request";

export async function getPlainCache(store: StoreContext, uid: string) {
  "use cache";
  cacheLife("catalog");
  tagCategory(store, uid);
  return uid;
}

export async function getInlineProfile(store: StoreContext, uid: string) {
  "use cache: remote";
  cacheLife({ revalidate: 60 });
  tagCategory(store, uid);
  return uid;
}

export async function getUntagged(store: StoreContext, uid: string) {
  "use cache: remote";
  cacheLife("catalog");
  return uid;
}
