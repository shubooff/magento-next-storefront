import "server-only";

import { unstable_rethrow } from "next/navigation";

import type { OrderPaymentStatus } from "@/lib/order/types";
import { readPaymentCookie, readSession } from "@/lib/session/cookies";
import type { PaymentCookie } from "@/lib/session/cookies";
import type { StoreContext } from "@/lib/store/request";

import { fetchOrderPayment } from "./operations";
import type { OrderPayment } from "./operations";
import type { CardOrder } from "./types";

// A placed card order whose payment may still wait for the shopper (spec 06 section 5.4, D-223). It
// is reached only through the sealed `sf_payment` cookie: the number in the address or an action's
// input must be the cookie's, and a customer's order needs that customer's session. Magento and,
// through it, Stripe say where the payment stands, each time it is asked.

const UNKNOWN: OrderPayment = {
  status: "UNKNOWN",
  number: null,
  total: null,
  billingCountry: null,
  clientSecret: null,
};

/** The visitor's card order with that number, and its payment now; null when this browser has none. */
export async function readCardPayment(
  store: StoreContext,
  number: string,
): Promise<{ readonly placed: PaymentCookie; readonly payment: OrderPayment } | null> {
  const [placed, session] = await Promise.all([readPaymentCookie(), readSession()]);
  if (!placed || placed.number !== number || placed.store !== store.code) return null;
  if (placed.customerId !== null && placed.customerId !== session?.customerId) return null;
  const token = placed.customerId === null ? undefined : session?.token;
  return { placed, payment: await askPayment({ store, token }, placed.cartId, number) };
}

/** Asks where an order's payment stands; `UNKNOWN` when no answer came, or one for another order. */
export async function askPayment(
  access: { readonly store: StoreContext; readonly token?: string },
  cartId: string,
  number: string,
): Promise<OrderPayment> {
  try {
    const payment = await fetchOrderPayment(access, cartId);
    // Nothing can be said of it any more, and nobody is asked to pay.
    if (payment === null) return { ...UNKNOWN, status: "NO_PAYMENT" };
    return payment.number === number ? payment : UNKNOWN;
  } catch (error) {
    unstable_rethrow(error);
    console.error("checkout: a card payment's state could not be read", { error: String(error) });
    return UNKNOWN;
  }
}

/** Whether nothing is left to do or say on the page that finishes a payment. */
export function isSettled(status: OrderPaymentStatus): boolean {
  return (
    status === "PAID" ||
    status === "CANCELED" ||
    status === "NO_PAYMENT" ||
    status === "NOTHING_TAKEN"
  );
}

/**
 * What the page that finishes a payment shows for `number`: the order while its payment waits or is
 * on its way, `settled` when the confirmation has the rest to say, null when this browser holds no
 * such order (another visitor's number, an older order's, one that does not exist: one answer).
 */
export async function readCardOrder(
  store: StoreContext,
  number: string,
): Promise<CardOrder | "settled" | null> {
  const read = await readCardPayment(store, number);
  if (!read) return null;
  const { placed, payment } = read;
  if (isSettled(payment.status)) return "settled";
  return {
    number,
    state:
      payment.status === "RECEIVED" || (payment.status === "UNKNOWN" && placed.reported)
        ? "received"
        : payment.status === "UNPAID"
          ? "open"
          : "unknown",
    total: payment.total,
    billingCountry: payment.billingCountry,
  };
}
