import { z } from "zod";

import { CardForm } from "@/components/checkout/card/form";

import type { PaymentAdapter, PaymentMethodInput } from "../types";
import { manifest } from "./manifest";

// Stripe, order first (spec 06, section 5.4). Stripe.js turns the card into a payment method's ID in
// the browser; Magento charges it inside `placeOrder`, or leaves the order waiting for the bank's
// check, which the shopper finishes on `/checkout?payment=<number>` (lib/checkout/card.ts).

/** Stripe's ID of a payment method: all the browser may send of a card. */
export const STRIPE_RESULT = z.strictObject({
  code: z.literal("stripe_payments"),
  paymentMethod: z.string().regex(/^pm_[A-Za-z0-9_]{1,250}$/),
});

export type StripeResult = z.infer<typeof STRIPE_RESULT>;

function toPaymentInput(result: StripeResult): PaymentMethodInput {
  return { code: result.code, stripe_payments: { payment_method: result.paymentMethod } };
}

export const stripeAdapter: PaymentAdapter<StripeResult> = {
  manifest,
  result: STRIPE_RESULT,
  toPaymentInput,
  form: CardForm,
  testData: {
    credentialNames: ["STRIPE_TEST_PUBLISHABLE_KEY", "STRIPE_TEST_SECRET_KEY"],
    // Stripe's public test numbers (https://docs.stripe.com/testing).
    cards: {
      success: "4242424242424242",
      challenge: "4000002760003184",
      decline: "4000000000000002",
    },
  },
};
