// Stripe.js in the browser (spec 06 section 5.4): loaded from Stripe's own host only when a card is
// chosen or a payment is finished, never on another page. The card's fields are Stripe's frames; no
// script of the shop sees a card number. What Stripe.js answers is never proof of a payment: every
// caller asks Magento after it (`finishCardPayment`).

import type { PaymentFormData, PaymentOutcome } from "@/lib/checkout/payment/types";

export const STRIPE_SRC = "https://js.stripe.com/v3/";

type StripeError = { readonly type?: string; readonly code?: string; readonly message?: string };
type Intent = { readonly status: string };
type IntentResult = { readonly paymentIntent?: Intent; readonly error?: StripeError };

export type StripeElement = {
  mount: (node: HTMLElement) => void;
  destroy: () => void;
  on: (event: "ready" | "loaderror", listener: () => void) => void;
};

export type StripeElements = {
  create: (type: "payment", options: Record<string, unknown>) => StripeElement;
  submit: () => Promise<{ readonly error?: StripeError }>;
  update: (options: Record<string, unknown>) => void;
};

/** The parts of Stripe.js the checkout uses (https://docs.stripe.com/js). */
export type StripeClient = {
  elements: (options: Record<string, unknown>) => StripeElements;
  createPaymentMethod: (options: {
    readonly elements: StripeElements;
  }) => Promise<{ readonly paymentMethod?: { readonly id: string }; readonly error?: StripeError }>;
  confirmPayment: (options: {
    readonly elements: StripeElements;
    readonly clientSecret: string;
    readonly confirmParams: { readonly return_url: string };
    readonly redirect: "if_required";
  }) => Promise<IntentResult>;
  handleNextAction: (options: { readonly clientSecret: string }) => Promise<IntentResult>;
  retrievePaymentIntent: (clientSecret: string) => Promise<IntentResult>;
};

type StripeConstructor = (key: string, options?: { readonly locale?: string }) => StripeClient;

declare global {
  interface Window {
    Stripe?: StripeConstructor;
  }
}

/** Loads Stripe.js once per page; after a failure the next call tries again. */
function loadScript(): Promise<StripeConstructor> {
  if (window.Stripe) return Promise.resolve(window.Stripe);
  return new Promise((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>(`script[src="${STRIPE_SRC}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = STRIPE_SRC;
      script.async = true;
      document.head.append(script);
    }
    const loading = script;
    const fail = () => {
      loading.remove();
      reject(new Error("Stripe.js could not be loaded"));
    };
    loading.addEventListener("load", () => (window.Stripe ? resolve(window.Stripe) : fail()));
    loading.addEventListener("error", fail);
  });
}

export async function loadStripe(
  publishableKey: string,
  locale: string | null,
): Promise<StripeClient> {
  const create = await loadScript();
  return create(publishableKey, locale ? { locale } : {});
}

/**
 * Magento's amount in the currency's smallest unit, as Stripe's form takes it. It only draws the
 * form: Magento charges the order's own total.
 */
export function minorUnits({ value, currency }: PaymentFormData["amount"]): number {
  const { maximumFractionDigits } = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions();
  return Math.round(value * 10 ** (maximumFractionDigits ?? 2));
}

/** What an answer about a payment intent means: `reported` when the money is taken, held or on its way. */
export function outcomeOf({ paymentIntent, error }: IntentResult): PaymentOutcome {
  if (error || !paymentIntent) return { kind: "failed" };
  return ["succeeded", "processing", "requires_capture"].includes(paymentIntent.status)
    ? { kind: "reported" }
    : { kind: "failed" };
}

/**
 * Opens the bank's check an order's payment waits for. `failed` too when the payment waits for a
 * card instead, since an earlier check failed: the page then asks for one.
 */
export async function openBankCheck(
  publishableKey: string,
  locale: string | null,
  clientSecret: string,
): Promise<PaymentOutcome> {
  const stripe = await loadStripe(publishableKey, locale);
  const now = await stripe.retrievePaymentIntent(clientSecret);
  // `handleNextAction` throws for a payment in any other state.
  if (now.paymentIntent?.status !== "requires_action") return outcomeOf(now);
  return outcomeOf(await stripe.handleNextAction({ clientSecret }));
}
