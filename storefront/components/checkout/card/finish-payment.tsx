"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import type { ReactNode } from "react";

import { continueFromQuote } from "@/components/checkout/address-step";
import { CardForm } from "@/components/checkout/card/form";
import { PlacementNote } from "@/components/checkout/placement-note";
import type { PlacementNoteState } from "@/components/checkout/placement-note";
import { leave } from "@/components/forms/server-form";
import { useTranslator } from "@/components/shell/locale-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { finishCardPayment } from "@/lib/checkout/action";
import type {
  PaymentFormData,
  PaymentFormHandle,
  PaymentOutcome,
} from "@/lib/checkout/payment/types";
import type { CardOrder } from "@/lib/checkout/types";
import { useKeepFocus } from "@/lib/hooks/use-keep-focus";
import { finishPaymentPath } from "@/lib/order/paths";

// "Finish your payment" (the Checkout-finish boards; spec 06 section 5.4, D-223): a placed card
// order whose payment waits for the bank's check, or for another card after a failed one. It is the
// same order and the same payment at Stripe every time, so nothing here can order or charge twice.
// Magento is asked before each attempt and after it, and only its answer decides what is shown.

type View = "open" | "unknown" | "refused" | "received";

const NOTES: Readonly<Record<View, PlacementNoteState>> = {
  open: { kind: "unfinished", unpaid: true },
  unknown: { kind: "unfinished", unpaid: false },
  refused: { kind: "refused" },
  received: { kind: "received" },
};

/** The placement's redirect asks the page to open the bank's check at once, this one time. */
const CHECK_NOW = "#check";

/** "Finish payment", or "Waiting for your bank…" while an attempt runs. */
export function FinishPaymentButton({
  waiting,
  disabled = false,
  onClick,
}: {
  waiting: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const t = useTranslator();
  return (
    <button
      type="button"
      data-slot="finish-payment"
      disabled={waiting || disabled}
      aria-busy={waiting || undefined}
      className={buttonVariants({ size: "lg" })}
      onClick={onClick}
    >
      {waiting ? t("checkout.bankWaiting") : t("checkout.finishPayment")}
    </button>
  );
}

export function FinishPayment({
  order,
  summary,
  form,
}: {
  order: Pick<CardOrder, "number" | "state">;
  /** "Your order … is placed. You pay ….", drawn by the server. */
  summary: ReactNode;
  form: PaymentFormData;
}) {
  const [view, setView] = useState<View>(order.state);
  /** The bank refused, or the payment waits for a card: Stripe's form is shown. */
  const [asksCard, setAsksCard] = useState(false);
  const [handle, setHandle] = useState<PaymentFormHandle | null>(null);
  const [pending, startTransition] = useTransition();
  useKeepFocus(pending);

  /** Asks Magento where the payment stands and shows it; the client secret while it is unpaid. */
  const ask = async (reported: boolean): Promise<string | null> => {
    const answer = await finishCardPayment({ number: order.number, reported });
    if (answer.ok) {
      await leave(answer.next);
      return null;
    }
    switch (answer.reason) {
      case "unpaid":
        return answer.clientSecret;
      case "gone":
        await leave("/cart");
        return null;
      case "received":
      case "unknown":
        setView(answer.reason);
        return null;
    }
  };

  const attempt = async (clientSecret: string): Promise<PaymentOutcome> => {
    if (asksCard && handle) {
      const back = new URL(finishPaymentPath(order.number), window.location.origin);
      return handle.pay(clientSecret, back.href);
    }
    if (!form.publishableKey) throw new Error("the shop has no publishable key");
    const { openBankCheck } = await import("./stripe");
    return openBankCheck(form.publishableKey, form.locale, clientSecret);
  };

  const finish = () => {
    startTransition(async () => {
      try {
        const secret = await ask(false);
        if (secret === null) return;
        // A script that throws may have sent the payment: Magento says what came of it.
        const outcome = await attempt(secret).catch(() => null);
        if (outcome?.kind === "incomplete") return;
        const still = await ask(outcome?.kind === "reported");
        if (still === null) return;
        if (outcome === null) return setView("open");
        if (outcome.kind === "reported") return setView("unknown");
        setView("refused");
        setAsksCard(true);
      } catch (error) {
        if (unstable_isUnrecognizedActionError(error)) return continueFromQuote();
        setView("unknown");
      }
    });
  };

  const checked = useRef(false);
  const checkNow = useEffectEvent(() => {
    if (checked.current || window.location.hash !== CHECK_NOW) return;
    checked.current = true;
    // Taken off the address, so a reload shows the page and waits for the shopper.
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
    if (order.state === "open") finish();
  });
  useEffect(() => checkNow(), []);

  const received = view === "received";
  return (
    <section
      data-slot="finish-payment-card"
      className="flex w-full max-w-160 flex-col gap-4 border bg-card p-5"
    >
      {summary}
      <PlacementNote state={pending ? { kind: "bank" } : NOTES[view]} />
      {asksCard && !received && <CardForm data={form} onReady={setHandle} otherMethods={false} />}
      {!received && (
        <FinishPaymentButton
          waiting={pending}
          disabled={asksCard && handle === null}
          onClick={finish}
        />
      )}
    </section>
  );
}
