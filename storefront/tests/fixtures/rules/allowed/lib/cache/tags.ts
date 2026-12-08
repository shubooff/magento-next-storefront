import { cacheTag } from "next/cache";
import type { StoreContext } from "@/lib/store/request";

export function tagProduct(store: StoreContext, sku: string) {
  cacheTag(`${store.code}:product:${sku}`);
}
