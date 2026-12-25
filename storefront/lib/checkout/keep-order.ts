import "server-only";

import { unstable_rethrow } from "next/navigation";

import type { BrowserContext } from "@/lib/magento/magento";
import { ORDER_NUMBER } from "@/lib/customer/limits";
import { finishPaymentPath } from "@/lib/order/paths";
import {
  clearEarlierOrder,
  readEarlierOrder,
  readPaymentCookie,
  writeGuestOrder,
  writePaymentCookie,
} from "@/lib/session/cookies";
import type { CartCookie, CustomerSession } from "@/lib/session/cookies";
import type { StoreContext } from "@/lib/store/request";

import { askPayment, isSettled } from "./card";
import { fetchCheckoutCart, fetchLostPayment, fetchOrderByCartId } from "./operations";
import type { CartAccess } from "@/lib/cart/operations";
import type { EarlierOrder } from "@/lib/cart/types";
import { settlePlacement } from "./placement";
import type { PlacedOrder, Placement, PlacementDeps } from "./placement";
import { redisPlacementStore } from "./placement-store";

// What becomes of a cart's order once it is placed, or found (spec 06 sections 5.2 and 5.4): the
// cookies that lead this browser back to it, and the page it leaves for. Shared by the placement's
// actions and by the cart's, which must not drop a cart whose order nobody has heard of.

/** A cart whose order may exist: how to reach it, and whose it is. */
export type OrderedCart = {
  readonly access: CartAccess;
  readonly cartId: string;
  /** The signed-in customer's ID, or null for a guest's cart. */
  readonly customerId: number | null;
};

export function placementDeps(store: StoreContext, cartId: string): PlacementDeps {
  return { store: redisPlacementStore, cart: `${store.code}:${cartId}`, now: Date.now };
}

/**
 * Where the cart's placement stands, `orderByCartId` settling an unknown outcome; never `placeOrder`.
 * `onFound` hears the order when this call is the one that finds it in Magento.
 */
export function settle(
  { access, cartId }: OrderedCart,
  onFound?: (order: PlacedOrder) => void,
  cartActive: () => Promise<boolean> = async () =>
    (await fetchCheckoutCart(access, cartId)) !== null,
): Promise<Placement> {
  return settlePlacement(
    placementDeps(access.store, cartId),
    async (card) => {
      const found = await fetchOrderByCartId(access, cartId);
      if (found.kind === "placed") onFound?.(found.order);
      if (found.kind !== "none" || !card) return found;
      // Not answered is not known.
      return fetchLostPayment(access, cartId).catch(() => ({ kind: "checking" as const }));
    },
    cartActive,
  );
}

export function confirmationPath(order: Pick<PlacedOrder, "number">): string {
  return `/checkout/confirmation/${encodeURIComponent(order.number)}`;
}

/**
 * Keeps this browser's way back to a placed order, and answers the page to leave for: its
 * confirmation, or, for a card order whose payment may still wait for the shopper, the page that
 * finishes it (`#check`: it opens the bank's check at once). With `keep`, a guest keeps the order's
 * number and token for the confirmation (spec 06 section 7), and a card order is noted in
 * `sf_payment_<number>` with its cart, never with its client secret (D-223). Without it the cookies
 * are another tab's and are not renewed; a payment that still waits is noted all the same when this
 * browser holds no note of it. An order found by its cart whose attempt did not
 * record how it is paid does not say so, so Magento is asked.
 */
export async function keepOrder(
  order: PlacedOrder,
  cart: OrderedCart,
  keep: boolean,
): Promise<string> {
  return (await keptOrder(order, cart, keep)).href;
}

/** As `keepOrder`, with what the shopper can be told of the order. */
async function keptOrder(
  order: PlacedOrder,
  { access, cartId, customerId }: OrderedCart,
  keep: boolean,
): Promise<EarlierOrder> {
  const known = { number: order.number, href: confirmationPath(order), unpaid: false };
  if (keep && customerId === null && order.token) {
    await writeGuestOrder({ number: order.number, token: order.token });
  }
  if (order.card === false) return known;
  const { status } = await askPayment(access, cartId, order.number);
  if (status === "NO_PAYMENT") return known;
  const waits = status === "UNPAID" || (status === "UNKNOWN" && order.card === true);
  // A number Magento could not have issued has no page that finishes its payment.
  if (
    ORDER_NUMBER.test(order.number) &&
    (keep || (waits && (await readPaymentCookie(order.number)) === null))
  ) {
    await writePaymentCookie({
      number: order.number,
      cartId,
      store: access.store.code,
      customerId,
      reported: status === "RECEIVED" || status === "PAID",
      finished: isSettled(status),
    });
  }
  // Not called unpaid without Magento's word for it: with no answer it may be paid.
  return waits
    ? {
        ...known,
        href: `${finishPaymentPath(order.number)}#check`,
        unpaid: status === "UNPAID",
      }
    : known;
}

/** The cart a cookie names, for a visitor who may ask for its order; null when they may not. */
export function orderedCart(
  cookie: CartCookie | null,
  session: CustomerSession | null,
  store: StoreContext,
  browser?: BrowserContext,
): OrderedCart | null {
  if (!cookie || cookie.store !== store.code) return null;
  if (cookie.owner === "guest") {
    return { access: { store, browser }, cartId: cookie.cartId, customerId: null };
  }
  return session
    ? {
        access: { store, browser, token: session.token },
        cartId: cookie.cartId,
        customerId: session.customerId,
      }
    : null;
}

/**
 * Where the order of a cart Magento no longer has stands. The cart may be gone because its order was
 * placed and the answer was lost, and its cookie is then the only way to that order (spec 06 section
 * 5.2). After `UNKNOWN_LIMIT_MS` with no order in Magento, and no charge at Stripe, it is given up.
 */
function orderOfGoneCart(cart: OrderedCart): Promise<Placement> {
  return settle(cart, undefined, async () => true);
}

/**
 * Whether a cart Magento no longer has must keep its cookie: its order is placed, or may be, or that
 * cannot be asked now. The checkout then leads to the order (`readCheckout`), and clears the cookie
 * when it leaves for it.
 */
export async function leadsToOrder(cart: OrderedCart | null): Promise<boolean> {
  if (!cart) return false;
  const { kind } = await orderOfGoneCart(cart);
  return kind !== "none" && kind !== "failed";
}

/**
 * Before the cookie of a cart Magento no longer has is replaced by a new cart's. `clear`: it leads to
 * no order, or to one that is now kept in its own cookies (`earlier`, for the shopper, who has not
 * heard of it). `charged`: its card was charged and no order was made (D-225), so its lines go nowhere
 * and the shop's e-mail tells the shopper. `wait`: an attempt may still place it, or it cannot be asked now, so the cart stays.
 * With `keep` false the visitor is not the one the order is told to, so nothing of it is kept or
 * answered but that there is one (`ordered`).
 */
export async function releaseCart(
  cart: OrderedCart | null,
  keep = true,
): Promise<
  | {
      readonly kind: "clear";
      readonly ordered?: boolean;
      readonly earlier?: EarlierOrder;
      readonly charged?: boolean;
    }
  | { readonly kind: "wait" }
> {
  if (!cart) return { kind: "clear" };
  const placement = await orderOfGoneCart(cart);
  switch (placement.kind) {
    case "none":
    case "failed":
      return { kind: "clear" };
    case "pending":
    case "unavailable":
      return { kind: "wait" };
    case "charged":
      return { kind: "clear", charged: true };
    case "placed":
      return keep
        ? {
            kind: "clear",
            ordered: true,
            earlier: await keptOrder(placement.order, cart, true),
          }
        : { kind: "clear", ordered: true };
  }
}

/** The shopper has heard of this cart's order: the drawer does not tell of it again (D-233). */
export async function heardOf(cartId: string): Promise<void> {
  if ((await readEarlierOrder())?.cartId === cartId) await clearEarlierOrder();
}

/**
 * The order of the guest cart this customer left behind at sign-in, once (D-233): asked for by an
 * add, whose answer tells of it. Null for any other customer, and while Magento has not said; it is
 * then asked for again by the next add. Never throws: the add it goes with is already made.
 */
export async function untoldOrder(
  session: CustomerSession,
  store: StoreContext,
  browser?: BrowserContext,
): Promise<EarlierOrder | null> {
  try {
    return await findUntold(session, store, browser);
  } catch (error) {
    unstable_rethrow(error);
    console.error("cart: an earlier order could not be told", { error: String(error) });
    return null;
  }
}

async function findUntold(
  session: CustomerSession,
  store: StoreContext,
  browser?: BrowserContext,
): Promise<EarlierOrder | null> {
  const note = await readEarlierOrder();
  if (!note || note.store !== store.code || note.customerId !== session.customerId) return null;
  const release = await releaseCart({
    access: { store, browser },
    cartId: note.cartId,
    customerId: null,
  });
  if (release.kind === "wait") return null;
  await clearEarlierOrder();
  return release.earlier ? { ...release.earlier, ownCart: true } : null;
}
