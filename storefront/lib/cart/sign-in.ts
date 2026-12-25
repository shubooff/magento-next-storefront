import "server-only";

import { unstable_rethrow } from "next/navigation";

import { orderedCart, releaseCart } from "@/lib/checkout/keep-order";
import { readPlacement } from "@/lib/checkout/placement";
import { redisPlacementStore } from "@/lib/checkout/placement-store";
import { MagentoUnauthenticated } from "@/lib/magento/magento";
import type { BrowserContext } from "@/lib/magento/magento";
import { withLock } from "@/lib/platform/redis";
import {
  clearCartCookie,
  readCartCookie,
  readEarlierOrder,
  writeCartCookie,
  writeEarlierOrder,
} from "@/lib/session/cookies";
import type { CustomerSession } from "@/lib/session/cookies";
import type { StoreContext } from "@/lib/store/request";

import { isCartGone } from "./errors";
import { fetchCustomerCartId, fetchMergeCarts } from "./operations";

/** How long the merge lock holds at most (spec 05 section 4.3). */
export const MERGE_LOCK_MS = 30_000;

/**
 * How a sign-in that finds the merge lock held waits for it: another sign-in of the same customer is
 * merging (a second tab, or a second device with a guest cart of its own), which takes well under a
 * second. Past these tries it gives up and the guest cart is left unmerged (logged).
 */
const MERGE_TRIES = 5;
const MERGE_WAIT_MS = 400;

/** The merge lock's key: one per customer, so two sign-ins of one customer never both merge. */
export function mergeLockKey(customerId: number): string {
  return `cart-merge:${customerId}`;
}

/**
 * The cart at sign-in (spec 05 section 4.3, D-128), called by the customer's Server Actions before
 * they write the session: its `customerCart` read also checks the new token. A guest cart the cookie
 * names, in this store view, is merged into the customer's Magento cart once, under a Redis lock
 * keyed by the customer; a caller that finds the lock held waits for it, then merges its own guest
 * cart (the same cart, merged by the holder, is then refused as gone and skipped); a guest cart whose
 * order is being placed, or may have been, is not merged (D-205), and while that is not known its
 * cookie stays, the only way to that order; `repairCart` and the next cart action ask again. Then `sf_cart`
 * names the customer's cart, and an order the shopper has not heard of is noted for this customer,
 * whose next add tells of it (`sf_earlier_order`, D-233); so the badge and the cart page show it from the first page after
 * sign-in. Sign-in never fails because of the cart: when Redis cannot be reached or the merge fails,
 * it is logged and the customer's cart is used. When the customer's cart cannot be read, a guest
 * cookie is kept (with a session it names no cart) and the merge is tried again by `repairCart`, which
 * the next page's badge read starts, or by the next cart action; any other cart cookie is cleared.
 *
 * Answers false, writing nothing, when Magento refuses the token itself: the caller then signs in
 * with another (a token issued in the second of a revocation, `signInWith` in `lib/customer/`), or
 * ends the session.
 */
export async function takeCartAtSignIn(
  session: CustomerSession,
  store: StoreContext,
  browser?: BrowserContext,
): Promise<boolean> {
  const access = { store, browser, token: session.token };
  const cookie = await readCartCookie();
  let cartId: string;
  try {
    cartId = await fetchCustomerCartId(access);
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof MagentoUnauthenticated) return false;
    console.error("cart: the customer's cart could not be read at sign-in", {
      error: String(error),
    });
    const guestCart = cookie?.owner === "guest" && cookie.store === store.code;
    if (cookie && !guestCart) await clearCartCookie();
    return true;
  }
  let waits = false;
  const placementOf = (guestCartId: string) =>
    readPlacement({
      store: redisPlacementStore,
      cart: `${store.code}:${guestCartId}`,
      now: Date.now,
    });
  if (cookie?.owner === "guest" && cookie.store === store.code && cookie.cartId !== cartId) {
    try {
      const looked = await mergeUnderLock(session.customerId, async () => {
        // A guest cart whose order is being placed, or was placed or may have been (spec 06 section
        // 5.2), is not merged: its lines would go into the customer's cart while that order stands.
        const placement = await placementOf(cookie.cartId);
        if (placement.kind !== "none") {
          // The first customer who signed in while the order was open is the one it is told to: for
          // another one it is only not merged, and nothing of it is kept.
          const note = await readEarlierOrder();
          const noted = note?.cartId === cookie.cartId;
          const theirs = !noted || note.customerId === session.customerId;
          const release = await releaseCart(orderedCart(cookie, null, store, browser), theirs);
          if (!noted && (release.kind === "wait" || release.earlier)) {
            await writeEarlierOrder({
              cartId: cookie.cartId,
              store: store.code,
              customerId: session.customerId,
            });
          }
          // Not known yet: this cookie is the only way to that order, so it stays. Found: the order is
          // kept in its own cookies, and the cookie names the customer's cart from here on.
          // Charged without an order (D-225): Magento has closed the cart. Given up after half an hour
          // without an order (`UNKNOWN_LIMIT_MS`): merged as any guest cart.
          waits = release.kind === "wait";
          if (release.kind === "wait" || release.ordered || release.charged) {
            const charged = release.kind === "clear" && release.charged === true;
            console.error(
              charged
                ? "cart: the guest cart was not merged: its card was charged without an order"
                : "cart: the guest cart was not merged: its order is being placed",
              { placement: placement.kind },
            );
            return;
          }
        }
        await fetchMergeCarts(access, cookie.cartId, cartId);
      });
      // Never looked at: a cart whose order may exist keeps its cookie, the only way to it, and the
      // next page or cart action looks again.
      if (!looked) waits = (await placementOf(cookie.cartId)).kind !== "none";
    } catch (error) {
      unstable_rethrow(error);
      // Gone: merged already by another tab's sign-in, or cleaned up by Magento. Nothing to log.
      if (!isCartGone(error)) {
        console.error("cart: the guest cart could not be merged at sign-in", {
          error: String(error),
        });
      }
    }
  }
  if (!waits) await writeCartCookie({ cartId, owner: "customer", store: store.code });
  return true;
}

/** Runs the merge under the customer's lock, waiting while another sign-in holds it; false if it never ran. */
async function mergeUnderLock(customerId: number, merge: () => Promise<void>): Promise<boolean> {
  for (let attempt = 1; attempt <= MERGE_TRIES; attempt += 1) {
    const outcome = await withLock(mergeLockKey(customerId), MERGE_LOCK_MS, merge);
    if (outcome.acquired) return true;
    if (attempt < MERGE_TRIES) await new Promise((resolve) => setTimeout(resolve, MERGE_WAIT_MS));
  }
  console.error("cart: the guest cart was not merged: another sign-in held the lock throughout");
  return false;
}
