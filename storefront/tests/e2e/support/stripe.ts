import type { BrowserContext } from "@playwright/test";

import { replaceAnswer } from "./fixture-origin";

// A stand-in for Stripe.js (#69, spec 06 section 5.4): no test of CI reaches Stripe. The page asks
// for Stripe's own address and the browser is answered with this script, so the policy, the loading
// and the page's own code are the real ones; what a card or a bank does is the test's to say.
// That the real script behaves so is shown with Stripe's test cards (magento-provider-check.yml).

export const STRIPE_SCRIPT = "https://js.stripe.com/v3/";
/** Shaped as Stripe's, so the page would treat a leak of it as one. */
export const CLIENT_SECRET = "pi_e2e_secret_standin";

export type StripeCall = { readonly name: string; readonly input: Record<string, unknown> };
/** What Stripe.js answers to a call; `status` is the payment's afterwards. */
type Answer = {
  readonly status?: string;
  readonly error?: string;
  /** Stripe.js throws instead of answering. */
  readonly throws?: string;
};

const SCRIPT = `
window.Stripe = (key, options) => {
  const call = async (name, input) => {
    const answer = await window.__stripeCall({ name, input: { ...input } });
    if (answer.throws) throw new Error(answer.throws);
    return answer;
  };
  const intent = ({ status, error }) =>
    error
      ? { error: { message: error, payment_intent: status && { status } } }
      : { paymentIntent: { status } };
  call("Stripe", { key, ...options });
  return {
    elements(group) {
      call("elements", { mode: group.mode, amount: group.amount, currency: group.currency, types: group.paymentMethodTypes });
      return {
        create() {
          const listeners = {};
          let frame;
          return {
            on(event, listener) { listeners[event] = listener; },
            mount(node) {
              frame = document.createElement("p");
              frame.textContent = "Stand-in card fields";
              frame.style.cssText = "margin:0;height:132px";
              node.append(frame);
              // As Stripe's own form (measured 2026-12-25): ready first, then its height, by its width,
              // in a frame that stands 4 px out of its place.
              if (window.__stripeHeights) {
                const width = node.getBoundingClientRect().width;
                const height = width < 288 ? 383.4 : width < 442 ? 305.9 : width < 592 ? 228.5 : 151;
                frame.style.margin = "-4px";
                frame.style.height = "230px";
                frame.style.transition = "height 400ms ease-out";
                setTimeout(() => { frame.style.height = height + "px"; }, 30);
              }
              setTimeout(() => listeners.ready?.(), 20);
              if (window.__stripeFailsLate) setTimeout(() => listeners.loaderror?.(), 60);
            },
            destroy() { frame?.remove(); },
          };
        },
        update(input) { call("update", input); },
        async submit() { return {}; },
      };
    },
    async createPaymentMethod() {
      const answer = await call("createPaymentMethod", {});
      return answer.error ? { error: { message: answer.error } } : { paymentMethod: { id: "pm_e2eStandin" } };
    },
    async retrievePaymentIntent() { return intent(await call("retrievePaymentIntent", {})); },
    async handleNextAction() { return intent(await call("handleNextAction", {})); },
    // The real script did not take the shop's form for a payment Magento's module had made (run
    // 51132369248): the card's ID is what it takes.
    async confirmPayment() { throw new Error("IntegrationError: the form is not this payment's"); },
    async confirmCardPayment(_secret, data) {
      return intent(await call("confirmCardPayment", data));
    },
  };
};
`;

type Respond = (call: StripeCall) => Promise<Answer | undefined> | Answer | undefined;
/** What answers a context's calls now: a function can be exposed to a context only once. */
const responders = new WeakMap<BrowserContext, { calls: StripeCall[]; respond: Respond }>();

/**
 * Answers the script's address in every page of the context. `respond` is asked for each call, and
 * can change what Magento says before Stripe.js answers, as the bank's check does.
 */
export async function standInForStripe(
  context: BrowserContext,
  respond: Respond,
): Promise<readonly StripeCall[]> {
  const calls: StripeCall[] = [];
  const known = responders.has(context);
  responders.set(context, { calls, respond });
  if (known) return calls;
  await context.exposeFunction("__stripeCall", async (call: StripeCall) => {
    const now = responders.get(context)!;
    now.calls.push(call);
    return (await now.respond(call)) ?? {};
  });
  await context.route(STRIPE_SCRIPT, (route) =>
    route.fulfill({ contentType: "text/javascript", body: SCRIPT }),
  );
  return calls;
}

/** What Magento answers about the payment of the card order placed from `cartId`, from now on. */
export async function paymentIs(
  cartId: string,
  number: string,
  status: "UNPAID" | "RECEIVED" | "PAID" | "CANCELED" | "UNKNOWN",
): Promise<void> {
  const answers = {
    OrderPayment: {
      status,
      order_number: number,
      grand_total: { value: 219.6, currency: "USD" },
      billing_country: "US",
      client_secret: status === "UNPAID" ? CLIENT_SECRET : null,
    },
    OrderPaymentStatus: { status, order_number: number },
  };
  for (const [operation, payment] of Object.entries(answers)) {
    await replaceAnswer(operation, { cartId }, { data: { orderPaymentByCartId: payment } }, 50);
  }
}

/** What Magento answers about the payment of a cart it made no order of (D-225), from now on. */
export async function lostPaymentIs(
  cartId: string,
  status: "NO_PAYMENT" | "UNKNOWN" | "TAKEN_WITHOUT_ORDER" | "HELD_WITHOUT_ORDER",
  told: boolean | null = null,
): Promise<void> {
  const answer = { orderPaymentByCartId: { status, shop_told: told } };
  await replaceAnswer("LostPayment", { cartId }, { data: answer }, 50);
}
