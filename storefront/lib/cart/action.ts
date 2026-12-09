"use server";

import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { MagentoUnauthenticated } from "@/lib/magento/magento";
import type { MagentoGraphQLError } from "@/lib/magento/magento";
import { isHuman } from "@/lib/platform/bot-check";
import { browserContext, requestStore } from "@/lib/session/context";
import {
  cartCookieDue,
  clearCartCookie,
  clearSession,
  readCartCookie,
  readSession,
  writeCartCookie,
} from "@/lib/session/cookies";
import type { CartCookie, CustomerSession } from "@/lib/session/cookies";
import type { StoreContext } from "@/lib/store/request";

import { isCartGone, isCartRefusal } from "./errors";
import { addToCartSchema, couponCodeSchema, quantitySchema, toCartItems } from "./input";
import {
  fetchAddToCart,
  fetchApplyCoupon,
  fetchCart,
  fetchCartQuantity,
  fetchCustomerCartId,
  fetchNewGuestCart,
  fetchRemoveCoupon,
  fetchRemoveLine,
  fetchUpdateLine,
} from "./operations";
import type { CartAccess, CartMutation } from "./operations";
import { takeCartAtSignIn } from "./sign-in";
import { cartSummary } from "./summary";
import { EMPTY_CART } from "./types";
import type { Cart, CartActionResult, CartSummary } from "./types";

// The cart's Server Actions (spec 05, section 4.2). Each parses its input with a strict schema, reads
// the session and the cart cookie itself, and acts only on the cookie's cart: no action takes a cart
// ID (spec 05 check 9). Each answers the full cart, never through cache tags, `updateTag` or
// `refresh` (spec 00 rule 3). The cookie is written when the cart is new or another one, and at
// most once a day otherwise: every write re-renders the current page in the action's answer (D-111).

const LINE_UID = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9+/=]+$/);
const UpdateLineInput = z.strictObject({ line: LINE_UID, quantity: quantitySchema });
const RemoveLineInput = z.strictObject({ line: LINE_UID });
const CouponInput = z.strictObject({ code: couponCodeSchema });

type Visitor = {
  readonly store: StoreContext;
  readonly session: CustomerSession | null;
  readonly cookie: CartCookie | null;
  readonly access: CartAccess;
};

async function visitor(): Promise<Visitor> {
  const [store, session, cookie, browser] = await Promise.all([
    requestStore(),
    readSession(),
    readCartCookie(),
    browserContext(),
  ]);
  return {
    store,
    session,
    cookie,
    access: { store, browser, ...(session && { token: session.token }) },
  };
}

/**
 * The cart this visitor's cookie names, if it may be used (spec 05, section 4.3): a customer's cart
 * only with a session, and only the store's own. A signed-in visitor without a customer cart cookie
 * gets the customer's Magento cart (P5-3 merges a guest cart at sign-in).
 */
async function currentCartId(visitor: Visitor): Promise<string | null> {
  const { cookie, session, store } = visitor;
  if (cookie && cookie.store === store.code) {
    if (cookie.owner === "guest" && !session) return cookie.cartId;
    if (cookie.owner === "customer" && session) return cookie.cartId;
  }
  if (session) return fetchCustomerCartId({ ...visitor.access, token: session.token });
  return null;
}

/**
 * A signed-in visitor whose cookie still names a guest cart in this store view: the sign-in could not
 * read the customer's cart, so the guest cart was not merged then (D-128). It is merged now, and the
 * cookie names the customer's cart. False when Magento refuses the session's token.
 */
function unmergedGuestCart(visitor: Visitor): boolean {
  const { cookie, session, store } = visitor;
  return session !== null && cookie?.owner === "guest" && cookie.store === store.code;
}

async function newCartId(visitor: Visitor): Promise<string> {
  const { session } = visitor;
  return session
    ? fetchCustomerCartId({ ...visitor.access, token: session.token })
    : fetchNewGuestCart(visitor.access);
}

/** Writes the cookie when it names another cart, or when its daily renewal is due. */
async function keepCookie(visitor: Visitor, cartId: string): Promise<void> {
  const owner = visitor.session ? "customer" : "guest";
  const { cookie, store } = visitor;
  if (
    cookie &&
    cookie.cartId === cartId &&
    cookie.owner === owner &&
    cookie.store === store.code &&
    !cartCookieDue(cookie)
  ) {
    return;
  }
  await writeCartCookie({ cartId, owner, store: store.code });
}

/** Writes the cookie for a cart just made, and answers the visitor as it now is. */
async function writeFreshCookie(visitor: Visitor, cartId: string): Promise<Visitor> {
  const owner = visitor.session ? "customer" : "guest";
  const cookie = { cartId, owner, store: visitor.store.code } as const;
  await writeCartCookie(cookie);
  return { ...visitor, cookie: { ...cookie, writtenAt: Math.floor(Date.now() / 1000) } };
}

/** Whether Magento still has the cart for this visitor; a read that fails otherwise throws. */
async function cartExists(visitor: Visitor, cartId: string): Promise<Cart | null> {
  try {
    return await fetchCart(visitor.access, cartId);
  } catch (error) {
    unstable_rethrow(error);
    if (isCartGone(error)) return null;
    throw error;
  }
}

function refusalMessages(error: MagentoGraphQLError): string[] {
  return error.errors.flatMap((entry) => (entry.message ? [entry.message] : []));
}

/**
 * Runs a cart mutation on the visitor's cart (spec 05, sections 4.2 and 4.3). Without a cart, `create`
 * makes one (the first add); otherwise there is nothing to change. When Magento refuses the mutation
 * and the cart is gone (the reconciler placed the order, the quote was cleaned up), the cookie is
 * dropped and, for an add, a new cart takes the mutation once; when the cart is still there, the
 * refusal is Magento's message about the input, with the cart unchanged.
 */
async function mutate(
  action: string,
  create: boolean,
  run: (access: CartAccess, cartId: string) => Promise<CartMutation>,
): Promise<CartActionResult> {
  let current: Visitor | null = null;
  try {
    current = await visitor();
    if (unmergedGuestCart(current) && current.session) {
      if (!(await takeCartAtSignIn(current.session, current.store, current.access.browser))) {
        throw new MagentoUnauthenticated("Magento refused the session's token", {
          operation: "CustomerCartId",
          status: 401,
        });
      }
      current = await visitor();
    }
    const shopper = current;
    let cartId = await currentCartId(shopper);
    const staleCookie = shopper.cookie !== null && cartId !== shopper.cookie.cartId;
    if (cartId === null) {
      if (staleCookie) await clearCartCookie();
      if (!create) return { ok: true, cart: EMPTY_CART, errors: [] };
      cartId = await newCartId(shopper);
    }
    let outcome: CartMutation;
    let holder = shopper;
    try {
      outcome = await run(shopper.access, cartId);
    } catch (error) {
      unstable_rethrow(error);
      if (!isCartRefusal(error)) throw error;
      const cart = await cartExists(shopper, cartId);
      if (cart) {
        await keepCookie(shopper, cartId);
        return { ok: false, reason: "refused", cart, errors: refusalMessages(error) };
      }
      await clearCartCookie();
      if (!create) return { ok: false, reason: "refused", cart: EMPTY_CART, errors: [] };
      // Once, on a new cart, whose cookie is written first: a refusal of the second try keeps it.
      cartId = await newCartId({ ...shopper, cookie: null });
      holder = await writeFreshCookie(shopper, cartId);
      try {
        outcome = await run(shopper.access, cartId);
      } catch (retryError) {
        unstable_rethrow(retryError);
        if (!isCartRefusal(retryError)) throw retryError;
        return {
          ok: false,
          reason: "refused",
          cart: EMPTY_CART,
          errors: refusalMessages(retryError),
        };
      }
    }
    await keepCookie(holder, cartId);
    // Magento answers an add it refused (not enough stock) with the cart unchanged and a message.
    if (!outcome.cart || outcome.errors.length > 0) {
      return { ok: false, reason: "refused", cart: outcome.cart, errors: outcome.errors };
    }
    return { ok: true, cart: outcome.cart, errors: [] };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof MagentoUnauthenticated && current?.session) {
      // The customer's token expired or was revoked: the session and its cart end together
      // (spec 05, sections 3 and 4.3), and the browser goes to sign-in (spec 05 check 5).
      await Promise.all([clearSession(), clearCartCookie()]);
      return { ok: false, reason: "expired", cart: EMPTY_CART, errors: [] };
    }
    console.error("cart: the action failed", { action, error: String(error) });
    return { ok: false, reason: "unavailable", cart: null, errors: [] };
  }
}

const INVALID: CartActionResult = { ok: false, reason: "invalid", cart: null, errors: [] };

/** Adds the buy box's choice; the first add creates the cart and its cookie. */
export async function addToCart(input: unknown): Promise<CartActionResult> {
  const parsed = addToCartSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const items = toCartItems(parsed.data);
  return mutate("addToCart", true, (access, cartId) => fetchAddToCart(access, cartId, items));
}

/** Sets a line's quantity: the last quantity the shopper chose (spec 05, section 4.2). */
export async function updateLine(input: unknown): Promise<CartActionResult> {
  const parsed = UpdateLineInput.safeParse(input);
  if (!parsed.success) return INVALID;
  const { line, quantity } = parsed.data;
  return mutate("updateLine", false, (access, cartId) =>
    fetchUpdateLine(access, cartId, line, quantity),
  );
}

export async function removeLine(input: unknown): Promise<CartActionResult> {
  const parsed = RemoveLineInput.safeParse(input);
  if (!parsed.success) return INVALID;
  const { line } = parsed.data;
  return mutate("removeLine", false, (access, cartId) => fetchRemoveLine(access, cartId, line));
}

/** Applies a coupon behind the bot check (spec 05, section 3). */
export async function applyCoupon(input: unknown): Promise<CartActionResult> {
  const parsed = CouponInput.safeParse(input);
  if (!parsed.success) return INVALID;
  const { code } = parsed.data;
  if (!(await isHuman("applyCoupon"))) {
    return { ok: false, reason: "bot", cart: null, errors: [] };
  }
  return mutate("applyCoupon", false, (access, cartId) => fetchApplyCoupon(access, cartId, code));
}

export async function removeCoupon(): Promise<CartActionResult> {
  return mutate("removeCoupon", false, (access, cartId) => fetchRemoveCoupon(access, cartId));
}

/**
 * The header badge's cart summary, read by the browser once the page shows (spec 03, section 2;
 * D-112): no shop page reads the request while it renders, so every one can be fully static.
 */
export async function loadCartSummary(): Promise<CartSummary> {
  return cartSummary(await requestStore());
}

/**
 * Clears a cart cookie that names no usable cart (spec 05, section 4.3): the badge's read found it
 * gone, and a Server Component cannot clear a cookie. It checks again itself, so a request cannot
 * clear a cart that is still there. When Magento refuses the customer's token, the session ends
 * with its cart (spec 05 section 3, Expiry), as `repairSession` does.
 */
export async function repairCart(): Promise<void> {
  try {
    const shopper = await visitor();
    const { cookie, session } = shopper;
    if (!cookie) return;
    if (unmergedGuestCart(shopper) && session) {
      if (!(await takeCartAtSignIn(session, shopper.store, shopper.access.browser))) {
        await Promise.all([clearSession(), clearCartCookie()]);
      }
      return;
    }
    const usable =
      cookie.store === shopper.store.code &&
      (cookie.owner === "customer") === (shopper.session !== null);
    if (usable) {
      try {
        if ((await fetchCartQuantity(shopper.access, cookie.cartId)) !== null) return;
      } catch (error) {
        unstable_rethrow(error);
        if (error instanceof MagentoUnauthenticated && shopper.session) {
          await Promise.all([clearSession(), clearCartCookie()]);
          return;
        }
        if (!isCartGone(error)) throw error;
      }
    }
    await clearCartCookie();
  } catch (error) {
    unstable_rethrow(error);
    console.error("cart: the repair failed", { error: String(error) });
  }
}
