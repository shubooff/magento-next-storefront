import type { ReactNode } from "react";

import { CardFormFailed, CardFormLoading } from "@/components/checkout/card/form";
import { DeliveryLoading } from "@/components/checkout/delivery-step";
import { CardNote, PlaceOrderButton } from "@/components/checkout/payment-step";

// The canvas's "Checkout · steps 2 and 3 states" (design/manifest.ts, spec 11; P6-6, P6-7): the real
// delivery step's loading body (`DeliveryLoading`), and the payment step's card form loading and
// failed, a declined card and a total that changed, each in the board's frame and with its note's
// words. The step's own side padding is the panel's here (stripped: the panel draws the body
// alone). The board's last panel, the phone's order summary opened, is checked by the browser tests
// (tests/e2e/fixture-origin/checkout.spec.ts).

export const ensureStatic = "navigation";

function Panel({ slot, note, children }: { slot: string; note: string; children: ReactNode }) {
  return (
    <section
      data-slot={`states-${slot}`}
      className="flex flex-col gap-2.5 border bg-card p-4 [&>[data-slot=checkout-delivery-loading]]:p-0"
    >
      <p className="figure m-0 text-xs leading-5 text-muted-foreground">{note}</p>
      {children}
    </section>
  );
}

export default function CheckoutDeliveryStatesFixture() {
  return (
    <main data-template="checkout-delivery-states" className="flex w-full flex-col gap-4 p-4">
      <h1 className="heading m-0 text-[20px] leading-7">
        Steps 2 and 3 states: loading, payment errors, summary
      </h1>
      <Panel slot="delivery-loading" note="delivery options loading">
        <DeliveryLoading />
      </Panel>
      <Panel slot="card-loading" note="card form loading">
        {/* The board's own box around a region the shop does not draw: 1 px and 12 px of room. */}
        <div data-slot="states-provider-region" className="border p-3">
          <CardFormLoading />
        </div>
        <PlaceOrderButton state="idle" disabled />
      </Panel>
      <Panel slot="card-failed" note="card form failed to load">
        <CardFormFailed otherMethods />
      </Panel>
      <Panel slot="card-declined" note="card declined, no order placed">
        <CardNote note="declined" total="" />
      </Panel>
      <Panel slot="total-changed" note="total changed since the page was drawn">
        <CardNote note={{ total: null }} total="$244.00" />
        <PlaceOrderButton state="idle" />
      </Panel>
    </main>
  );
}
