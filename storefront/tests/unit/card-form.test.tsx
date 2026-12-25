// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Stripe's form before it is shown (#747): what the page tells Stripe while the form still settles.

const update = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/components/checkout/card/stripe", async (original) => ({
  ...(await original<typeof import("@/components/checkout/card/stripe")>()),
  loadStripe: async () => ({
    elements: () => ({
      update,
      // Mounted, and never "ready".
      create: () => ({ mount: () => {}, destroy: () => {}, on: () => {} }),
    }),
  }),
}));

const { default: StripeForm } = await import("@/components/checkout/card/stripe-form");

let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe("the card's form while it loads", () => {
  it("tells Stripe a total that changes before the form is shown", async () => {
    const form = (value: number) => (
      <StripeForm
        data={{
          publishableKey: "pk_test_unit",
          locale: "en",
          amount: { value, currency: "USD" },
          country: "US",
          postcode: null,
        }}
        onReady={() => {}}
        otherMethods
      />
    );
    await act(async () => root.render(form(219.6)));
    update.mockClear();
    await act(async () => root.render(form(209.6)));
    expect(update).toHaveBeenCalledWith({ amount: 20_960, currency: "usd" });
  });
});
