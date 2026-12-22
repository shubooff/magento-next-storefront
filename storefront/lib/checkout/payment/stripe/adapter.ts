import { z } from "zod";

import type { PaymentAdapter } from "../types";
import { manifest } from "./manifest";

// Only the callback pass-through is built (#64): with no `form`, the registry offers no
// `stripe_payments` and no result can reach this adapter. #69 adds the form, the result's schema and
// its mapping.
export const stripeAdapter: PaymentAdapter<never> = {
  manifest,
  result: z.never(),
  toPaymentInput: () => {
    throw new Error("the Stripe adapter has no form yet (#69)");
  },
  testData: { credentialNames: [], cards: {} },
};
