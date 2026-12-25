import "server-only";

import { unstable_rethrow } from "next/navigation";

import { MagentoUnauthenticated } from "@/lib/magento/magento";
import { CARD_METHOD } from "@/lib/customer/cancellation";
import { readGuestOrder, readPaymentCookie, readSession } from "@/lib/session/cookies";
import type { StoreContext } from "@/lib/store/request";

import { cancellationLinkSchema, trackingLinkSchema } from "./input";
import {
  fetchCancellationOrder,
  fetchCustomerOrderConfirmation,
  fetchGuestOrderByToken,
  fetchOrderPaymentStatus,
  fetchShipmentTracking,
} from "./operations";
import type {
  CancellationRead,
  ConfirmationPayment,
  ConfirmationRead,
  OrderConfirmation,
  OrderPaymentStatus,
  TrackingRead,
} from "./types";

// The confirmation page's and the guest order page's reads (spec 06 section 7; spec 05 section 3),
// at request time inside a page's hole and never cached (spec 00 rule 1). The order's number comes
// from the URL, but the order is read only with what the visitor's cookies hold: the guest's order
// token (`sf_guest_order`) for that number, or the customer's session. A failure to reach Magento
// throws, so the hole shows its error and retry.

/**
 * What the confirmation says of a payment. Magento's and Stripe's answer decides. Without one it
 * says nothing, since the order can be a paid one on hold, unless Stripe reported success in this
 * browser (`reported`): then the payment is being confirmed. Only an order known to be unpaid is
 * called unfinished (spec 06 section 7).
 */
export function confirmationPayment(
  status: OrderPaymentStatus,
  reported: boolean,
): ConfirmationPayment {
  switch (status) {
    case "RECEIVED":
      return "confirming";
    case "UNPAID":
      return "unfinished";
    case "CANCELED":
      return "canceled";
    case "TAKEN_WITHOUT_ORDER":
    case "HELD_WITHOUT_ORDER":
    case "UNKNOWN":
      return reported ? "confirming" : "settled";
    case "PAID":
    case "NO_PAYMENT":
    case "NOTHING_TAKEN":
      return "settled";
  }
}

/**
 * Where a card order's payment stands, for the browser that placed it: only while it holds that
 * order's `sf_payment_<number>`, in this store, and a customer's only with that customer's session. Any other
 * order, and any other browser, reads the method alone.
 */
async function readPayment(
  store: StoreContext,
  order: Pick<OrderConfirmation, "number" | "paymentCode">,
): Promise<ConfirmationPayment> {
  if (order.paymentCode !== CARD_METHOD) return "settled";
  const [placed, session] = await Promise.all([readPaymentCookie(order.number), readSession()]);
  if (!placed || placed.store !== store.code) return "settled";
  if (placed.customerId !== null && placed.customerId !== session?.customerId) return "settled";
  const token = placed.customerId === null ? undefined : session?.token;
  let status: OrderPaymentStatus;
  try {
    status = await fetchOrderPaymentStatus({ store }, token, placed.cartId, placed.number);
  } catch (error) {
    unstable_rethrow(error);
    // The order is shown all the same (spec 00 rule 21).
    console.error("order: the payment's state could not be read", { error: String(error) });
    status = "UNKNOWN";
  }
  return confirmationPayment(status, placed.reported);
}

/**
 * The order the confirmation page shows for `number`: a guest's while `sf_guest_order` holds that
 * number, else the signed-in customer's order with that number, else only the number.
 */
export async function readConfirmation(
  store: StoreContext,
  number: string,
): Promise<ConfirmationRead> {
  const guest = await readGuestOrder();
  if (guest && guest.number === number) {
    const order = await fetchGuestOrderByToken({ store }, guest.token);
    if (order && order.number === number) {
      return { kind: "order", order, payment: await readPayment(store, order) };
    }
  }
  // The guest's order is no longer readable here after 30 minutes; its payment still is.
  const numberOnly = async (): Promise<ConfirmationRead> => ({
    kind: "number",
    payment: await readPayment(store, { number, paymentCode: CARD_METHOD }),
  });
  const session = await readSession();
  if (!session) return numberOnly();
  try {
    const order = await fetchCustomerOrderConfirmation({ store }, session.token, number);
    return order
      ? { kind: "order", order, payment: await readPayment(store, order) }
      : numberOnly();
  } catch (error) {
    // A session Magento no longer takes shows what a guest without the cookie sees.
    if (error instanceof MagentoUnauthenticated) return numberOnly();
    throw error;
  }
}

/**
 * The guest's order with that number, as "Find a guest order" found it (or the checkout placed
 * it): only while `sf_guest_order` holds that number; null otherwise, or when Magento no longer
 * finds it.
 */
export async function readGuestOrderView(
  store: StoreContext,
  number: string,
): Promise<OrderConfirmation | null> {
  const guest = await readGuestOrder();
  if (!guest || guest.number !== number) return null;
  const order = await fetchGuestOrderByToken({ store }, guest.token, { reasons: true });
  return order && order.number === number ? order : null;
}

/**
 * What Magento's cancellation link opens (D-208): a read, so a mail scanner's visit changes nothing.
 * The link is parsed with a strict schema, and the order read with the token it carries. Whether
 * its key still holds only Magento's mutation says, once the button is pressed.
 */
export async function readGuestCancellation(
  store: StoreContext,
  query: Readonly<Record<string, string | string[] | undefined>>,
): Promise<CancellationRead> {
  const parsed = cancellationLinkSchema.safeParse({
    order_id: query.order_id,
    confirmation_key: query.confirmation_key,
    orderRef: query.orderRef,
  });
  if (!parsed.success) return { kind: "invalid" };
  const link = parsed.data;
  const order = await fetchCancellationOrder({ store }, link);
  if (order?.open) return { kind: "open", number: order.number, link };
  return order?.canceled ? { kind: "canceled", number: order.number } : { kind: "invalid" };
}

/**
 * What Magento's tracking link opens (spec 06 section 4, D-245). A hash of another shape is not sent
 * to Magento. The log has the error alone, never the hash: it is the key to the page.
 */
export async function readTracking(
  store: StoreContext,
  query: Readonly<Record<string, string | string[] | undefined>>,
): Promise<TrackingRead> {
  const parsed = trackingLinkSchema.safeParse({ hash: query.hash });
  if (!parsed.success) return { kind: "invalid" };
  try {
    const shipments = await fetchShipmentTracking({ store }, parsed.data.hash);
    return shipments ? { kind: "shipments", shipments } : { kind: "invalid" };
  } catch (error) {
    unstable_rethrow(error);
    console.error("order: the tracking could not be read", { error: String(error) });
    return { kind: "unavailable" };
  }
}
