import type { StoreContext } from "@/lib/store/request";

export async function productBySku(store: StoreContext, sku: string) {
  return { store, sku };
}

export async function getCategory(uid: string) {
  return uid;
}
