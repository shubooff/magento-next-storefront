import type { StoreConfig } from "@/lib/store/types";

/** The store's locale and display currency; both come from getStoreConfig(store), never from code. */
export type MoneyFormat = Pick<StoreConfig, "locale" | "currency">;

export function formatMoney(amount: number, format: MoneyFormat): string {
  return new Intl.NumberFormat(format.locale, {
    style: "currency",
    currency: format.currency,
  }).format(amount);
}
