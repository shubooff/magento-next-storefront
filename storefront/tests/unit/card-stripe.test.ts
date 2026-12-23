import { describe, expect, it } from "vitest";

import { minorUnits, outcomeOf } from "@/components/checkout/card/stripe";

// What the browser makes of Stripe.js's answers (spec 06 section 5.4): a report chooses the next
// question to Magento and is never proof of a payment.

describe("outcomeOf", () => {
  it.each(["succeeded", "processing", "requires_capture"])("reports %s", (status) => {
    expect(outcomeOf({ paymentIntent: { status } })).toEqual({ kind: "reported" });
  });

  it("says a card was refused only when the payment waits for one", () => {
    const status = "requires_payment_method";
    expect(outcomeOf({ paymentIntent: { status } })).toEqual({ kind: "failed" });
    const error = { type: "card_error", payment_intent: { status } };
    expect(outcomeOf({ error })).toEqual({ kind: "failed" });
  });

  it.each(["requires_action", "canceled", "something_new"])("blames no bank for %s", (status) => {
    expect(outcomeOf({ paymentIntent: { status } })).toEqual({ kind: "none" });
  });

  it("blames no bank when Stripe could not be reached or failed itself", () => {
    for (const type of ["api_connection_error", "api_error", undefined]) {
      expect(outcomeOf({ error: { type } })).toEqual({ kind: "none" });
    }
    expect(outcomeOf({})).toEqual({ kind: "none" });
  });

  it("reports money Stripe names beside an error: nobody is asked to pay it again", () => {
    expect(outcomeOf({ error: { payment_intent: { status: "succeeded" } } }).kind).toBe("reported");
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

  it("counts as Stripe does where a currency has no decimals of its own", () => {
    for (const currency of ["ISK", "UGX", "HUF", "TWD", "IDR", "COP"]) {
      expect(minorUnits({ value: 500, currency })).toBe(50_000);
    }
    expect(minorUnits({ value: 500, currency: "MGA" })).toBe(500);
    // No fraction of a króna can be charged; of a forint it can.
    expect(minorUnits({ value: 500.4, currency: "ISK" })).toBe(50_000);
    expect(minorUnits({ value: 1234.56, currency: "HUF" })).toBe(123_456);
  });
});
