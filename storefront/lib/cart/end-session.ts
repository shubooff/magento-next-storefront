import "server-only";

import { readPlacement } from "@/lib/checkout/placement";
import { placementDeps } from "@/lib/checkout/keep-order";
import { clearCartCookie, clearSession, readCartCookie } from "@/lib/session/cookies";
import { requestStore } from "@/lib/session/context";

/**
 * Ends the customer's session with its cart (spec 05 sections 3 and 4.3): signed out, or a token Magento
 * no longer takes. Only a guest's cart whose order may be on its way keeps its cookie (#74): it was never
 * the customer's, and nothing else leads to that order.
 */
export async function endSession(): Promise<void> {
  const cookie = await readCartCookie();
  const keep = cookie?.owner === "guest" && (await mayHaveOrder(cookie.store, cookie.cartId));
  await Promise.all([clearSession(), keep ? undefined : clearCartCookie()]);
}

async function mayHaveOrder(storeCode: string, cartId: string): Promise<boolean> {
  const store = await requestStore();
  if (store.code !== storeCode) return false;
  const placement = await readPlacement(placementDeps(store, cartId));
  return placement.kind === "pending" || placement.kind === "placed";
}
