import { describe, expect, it } from "vitest";

import { minorUnits, outcomeOf } from "@/components/checkout/card/stripe";

// What the browser makes of Stripe.js's answers (spec 06 section 5.4): a report chooses the next
// question to Magento and is never proof of a payment.

describe("outcomeOf", () => {
  it.each(["succeeded", "processing", "requires_capture"])("reports %s", (status) => {
    expect(outcomeOf({ paymentIntent: { status } })).toEqual({ kind: "reported" });
  });

  it.each(["requires_payment_method", "requires_action", "canceled", "something_new"])(
    "does not report %s",
    (status) => {
      expect(outcomeOf({ paymentIntent: { status } })).toEqual({ kind: "failed" });
    },
  );

  it("does not report an error, whatever comes with it, or an empty answer", () => {
    expect(outcomeOf({ error: {}, paymentIntent: { status: "succeeded" } }).kind).toBe("failed");
    expect(outcomeOf({}).kind).toBe("failed");
  });
});

describe("minorUnits", () => {
  it("counts in the currency's own smallest unit, without a fraction", () => {
    expect(minorUnits({ value: 60, currency: "USD" })).toBe(6000);
    expect(minorUnits({ value: 19.99, currency: "EUR" })).toBe(1999);
    expect(minorUnits({ value: 1.005, currency: "USD" })).toBe(100);
    expect(minorUnits({ value: 500, currency: "JPY" })).toBe(500);
    expect(minorUnits({ value: 1.234, currency: "KWD" })).toBe(1234);
  });
});
