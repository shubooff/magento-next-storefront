import type { ReactNode } from "react";

import {
  ConfirmationCanceled,
  ConfirmationPayment,
  ConfirmationUnfinished,
} from "@/components/checkout/confirmation-view";
import { translator } from "@/lib/i18n/messages";

// The canvas's "Order confirmation · card payment states" (design/manifest.ts, spec 11; #69): what
// the confirmation says of a card order by its payment, each the page's own part under the board's
// state line. The number is the Confirmation boards' (tests/e2e/support/guest-order.ts).

export const ensureStatic = "navigation";

const NUMBER = "00000000042";
const t = translator("en-US");

function State({ slot, code, children }: { slot: string; code: string; children: ReactNode }) {
  return (
    <section data-slot={`states-payment-${slot}`} className="flex flex-col gap-2.5">
      <p className="figure m-0 text-xs leading-[14px] text-muted-foreground">{code}</p>
      {children}
    </section>
  );
}

export default function ConfirmationPaymentStatesFixture() {
  return (
    <main data-template="confirmation-payment-states" className="flex w-full flex-col gap-4 p-4">
      <h1 className="heading m-0 text-[20px] leading-7">
        The confirmation of a card order, by payment
      </h1>
      <State slot="confirming" code="paid, waiting for Stripe's webhook">
        <ConfirmationPayment
          order={{
            paymentCode: "stripe_payments",
            paymentInstructions: null,
            paymentMethods: ["Card"],
          }}
          confirming
          t={t}
        />
      </State>
      <State slot="unfinished" code="not paid yet">
        <ConfirmationUnfinished number={NUMBER} t={t} />
      </State>
      <State slot="canceled" code="canceled, never paid">
        <ConfirmationCanceled number={NUMBER} t={t} />
      </State>
    </main>
  );
}
