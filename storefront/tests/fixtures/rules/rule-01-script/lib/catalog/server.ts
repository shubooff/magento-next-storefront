import { cacheLife } from "next/cache";
import { tagProduct } from "@/lib/cache/tags";
import type { CustomerToken } from "@/lib/customer/token";
import type { StoreContext } from "@/lib/store/request";
import type { ProductSort } from "./types";

export async function getProductForCustomer(store: StoreContext, sku: string, token: CustomerToken) {
  "use cache: remote";
  cacheLife("catalog");
  tagProduct(store, sku);
  return { store, sku, token };
}

export async function getProductInline(store: StoreContext, options: { customerId: string }) {
  "use cache: remote";
  cacheLife("catalog");
  tagProduct(store, options.customerId);
  return options;
}

export async function getListing(store: StoreContext, uid: string, sort: ProductSort, page?: number) {
  "use cache: remote";
  cacheLife("catalog");
  tagProduct(store, uid);
  return { uid, sort, page };
}
