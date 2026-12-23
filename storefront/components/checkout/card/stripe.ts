// Stripe.js in the browser (spec 06 section 5.4): loaded from Stripe's own host only when a card is
// chosen or a payment is finished, never on another page. The card's fields are Stripe's frames; no
// script of the shop sees a card number. What Stripe.js answers is never proof of a payment: every
// caller asks Magento after it (`finishCardPayment`).

import type { PaymentFormData, PaymentOutcome } from "@/lib/checkout/payment/types";

export const STRIPE_SRC = "https://js.stripe.com/v3/";

type Intent = { readonly status: string };
type StripeError = {
  readonly type?: string;
  readonly code?: string;
  readonly message?: string;
  readonly payment_intent?: Intent;
};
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
  confirmCardPayment: (
    clientSecret: string,
    data: { readonly payment_method: string; readonly return_url: string },
  ) => Promise<IntentResult>;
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
 * How Stripe counts a currency's amounts (https://docs.stripe.com/currencies): two decimals unless it
 * is listed here. Not the browser's own data, which gives HUF, IDR or COP none, nor the currency's own
 * decimals: Stripe still counts ISK and UGX, which have none, in hundredths.
 */
const ZERO_DECIMAL = new Set(
  "BIF CLP DJF GNF JPY KMF KRW MGA PYG RWF VND VUV XAF XOF XPF".split(" "),
);
/** Counted in hundredths, and never a fraction of one. */
const WHOLE_ONLY = new Set(["ISK", "UGX"]);
const THREE_DECIMAL = new Set("BHD JOD KWD OMR TND".split(" "));

/**
 * Magento's amount in the currency's smallest unit, as Stripe's form takes it. It only draws the
 * form: Magento charges the order's own total.
 */
export function minorUnits({ value, currency }: PaymentFormData["amount"]): number {
  if (ZERO_DECIMAL.has(currency)) return Math.round(value);
  if (WHOLE_ONLY.has(currency)) return Math.round(value) * 100;
  if (THREE_DECIMAL.has(currency)) return Math.round(value * 1000);
  return Math.round(value * 100);
}

const REPORTED = new Set(["succeeded", "processing", "requires_capture"]);

/**
 * What an answer about a payment intent means: `reported` when the money is taken, held or on its
 * way; `failed` only when the payment now waits for a card, so a card was refused or its check was
 * failed; `none` for anything else (Stripe could not be reached, a fault of its own, a check that is
 * still open), which says nothing about the bank.
 */
export function outcomeOf({ paymentIntent, error }: IntentResult): PaymentOutcome {
  const status = (error ? error.payment_intent : paymentIntent)?.status ?? "";
  if (REPORTED.has(status)) return { kind: "reported" };
  return { kind: status === "requires_payment_method" ? "failed" : "none" };
}

/**
 * Opens the bank's check an order's payment waits for. `failed` when the payment waits for a card
 * instead, since an earlier check failed: the page then asks for one.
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
  const after = outcomeOf(await stripe.handleNextAction({ clientSecret }));
  // An error does not always carry the payment: how it stands now is asked, not assumed.
  return after.kind === "none"
    ? outcomeOf(await stripe.retrievePaymentIntent(clientSecret))
    : after;
}
