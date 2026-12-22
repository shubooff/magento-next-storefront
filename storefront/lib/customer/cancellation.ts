import type { OrderDetail } from "./types";

/** Stripe's method code in Magento. */
export const CARD_METHOD = "stripe_payments";

type Payments = {
  readonly payment_methods?: readonly ({ readonly type: string } | null)[] | null;
};

/** An order paid by card, through Stripe's module. */
export function isCardOrder(order: Payments): boolean {
  return (order.payment_methods ?? []).some((method) => method?.type === CARD_METHOD);
}

/**
 * Whether the storefront offers an order's cancellation: Magento does (`available_actions`), and it
 * is not a card order. Magento 2.4.9 answers an error when a paid one is canceled and refunds
 * nothing (magento/magento2 #40302), and GraphQL does not say for certain whether a card order is
 * paid: its payment can be at Stripe before Magento has heard of it. An unpaid one Magento cancels
 * by itself; a paid one is the merchant's to refund (D-223).
 */
export function offersCancellation(
  order: Payments & { readonly available_actions: readonly (string | null)[] },
): boolean {
  return order.available_actions.includes("CANCEL") && !isCardOrder(order);
}

/**
 * What the order's page says after a cancellation request (#401), from what Magento now answers:
 * `done` once Magento no longer offers the cancellation and the order is canceled, or refunded (a
 * paid order is refunded and closed rather than its items canceled); `unknown` while it still
 * offers it or the order is in another state, so the customer reads Magento's status and can ask
 * again. The storefront decides nothing: the `?cancel=` parameter only says a request was sent.
 */
export function cancellationOutcome(order: OrderDetail): "done" | "unknown" {
  return !order.canCancel && (order.tone === "canceled" || order.tone === "refunded")
    ? "done"
    : "unknown";
}
