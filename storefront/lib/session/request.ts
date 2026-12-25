import type { NextRequest } from "next/server";

import { ORDER_NUMBER } from "@/lib/customer/limits";

// Cookie names and presence checks for proxy.ts (spec 00 section 3; spec 02 section 5). The proxy
// never unseals a cookie: an expired or tampered one is handled by the page that reads it.

export const SESSION_COOKIE = "sf_session";
export const CART_COOKIE = "sf_cart";
export const GUEST_ORDER_COOKIE = "sf_guest_order";
/**
 * `sf_payment_<order number>`: a card order of this browser whose payment may not be settled yet,
 * one cookie for each (D-223, D-234). The bare name is the one cookie of before D-234, read for the
 * day it lives.
 */
export const PAYMENT_COOKIE = "sf_payment";
/** `sf_earlier_order`: a guest cart whose order a signed-in customer has not heard of (D-233). */
export const EARLIER_ORDER_COOKIE = "sf_earlier_order";
export const EDITOR_COOKIE = "sf_editor";
/**
 * `sf_cart_lines`: how many lines the visitor's cart had when the browser last knew, a plain number
 * the browser writes (not sealed, not httpOnly: it is only a placeholder's hint, D-123). The cart
 * page's server reads it to draw that many placeholder lines on a full load.
 */
export const CART_LINES_COOKIE = "sf_cart_lines";

type WithCookies = Pick<NextRequest, "cookies">;

function present(request: WithCookies, name: string): boolean {
  return Boolean(request.cookies.get(name)?.value);
}

export function hasSessionCookie(request: WithCookies): boolean {
  return present(request, SESSION_COOKIE);
}

export function hasCartCookie(request: WithCookies): boolean {
  return present(request, CART_COOKIE);
}

/** The name of an order's payment cookie; null for a number Magento could not have issued. */
export function paymentCookieName(number: string): string | null {
  return ORDER_NUMBER.test(number) ? `${PAYMENT_COOKIE}_${number}` : null;
}

export function hasPaymentCookie(request: WithCookies, number: string): boolean {
  const name = paymentCookieName(number);
  return name !== null && (present(request, name) || present(request, PAYMENT_COOKIE));
}

export function hasEditorCookie(request: WithCookies): boolean {
  return present(request, EDITOR_COOKIE);
}
