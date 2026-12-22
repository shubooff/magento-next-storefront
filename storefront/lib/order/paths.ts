// The guest order pages' addresses (spec 05 section 3, P6-9).

/** The guest order page: the lookup form, or the order `sf_guest_order` holds for `number`. */
export const GUEST_ORDER_PAGE = "/sales/guest/view";

/** The guest order page for this number: its order while `sf_guest_order` holds it. */
export function guestOrderPath(number: string, query: Record<string, string> = {}): string {
  return `${GUEST_ORDER_PAGE}?${new URLSearchParams({ order: number, ...query })}`;
}

/** Where a placed card order's payment is finished (spec 06 section 5.4): on the checkout's page. */
export function finishPaymentPath(number: string): string {
  return `/checkout?${new URLSearchParams({ payment: number })}`;
}
