import { cacheLife } from "next/cache";
import { tagProducts } from "@/lib/cache/tags";
import type { StoreContext } from "@/lib/store/request";

// Within the budget on its own; the entries below that call it are not.
export async function getRail(store: StoreContext, uids: readonly string[]) {
  "use cache: remote";
  cacheLife("catalog");
  tagProducts(uids.map((uid) => ({ uid })));
  return store.code;
}
