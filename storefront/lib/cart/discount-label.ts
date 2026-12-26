import type { ClientTranslate } from "@/lib/i18n/translate";

/**
 * What a discount's row is called: "Discount" with the name Magento gives it in brackets, or the
 * word alone when that name is empty or the same word (#780), which Magento sends for a cart rule
 * without a label of its own.
 */
export function discountLabel(label: string, t: ClientTranslate): string {
  const word = t("cart.discountUnnamed");
  const name = label.trim().toLowerCase();
  return name === "" || name === word.toLowerCase() ? word : t("cart.discount", { label });
}
