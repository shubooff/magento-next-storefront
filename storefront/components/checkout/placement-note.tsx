"use client";

import type { ComponentType } from "react";
import { CircleAlertIcon, ClockIcon, TriangleAlertIcon } from "lucide-react";

import { useTranslator } from "@/components/shell/locale-provider";
import { Spinner } from "@/components/ui/spinner";
import type { ChargedCart } from "@/lib/checkout/types";
import { cn } from "cn";

// The note above "Place order", by the placement's state (the board `Checkout-placement-states`;
// spec 06 section 5.2): an icon, a title and a line, in ink, or in the destructive or warning
// colour; while placing, the icon is the design system's spinner, turning (the owner, 2026-12-20,
// #69 point 7). Placing and confirming are statuses read as they change; a failure is an alert.

export type PlacementNoteState =
  | { readonly kind: "placing" }
  | { readonly kind: "unknown" }
  | { readonly kind: "failed"; readonly message: string | null }
  /** Magento refused a card order and closed the cart: whether the card was charged is asked. */
  | { readonly kind: "charge-check" }
  /** The card was charged, or the amount held, and Magento saved no order (D-225). */
  | ({ readonly kind: "charged" } & ChargedCart)
  | { readonly kind: "busy" }
  | { readonly kind: "error"; readonly message: string }
  /** A placed card order: the bank's check is open. */
  | { readonly kind: "bank" }
  /** Its payment is not finished: Stripe has said that nothing was taken. */
  | { readonly kind: "unfinished" }
  /** Nobody has said where its payment stands. */
  | { readonly kind: "checking" }
  /** The bank's check failed, and Stripe has said that nothing was taken. */
  | { readonly kind: "refused" }
  /** Stripe has the money and Magento has not confirmed it yet. */
  | { readonly kind: "received" };

type Parts = readonly [
  ComponentType<{ className?: string }>,
  string,
  string,
  "ink" | "destructive" | "warning",
];

function noteParts(state: PlacementNoteState, t: ReturnType<typeof useTranslator>): Parts {
  switch (state.kind) {
    case "placing":
      return [Spinner, t("checkout.placing"), t("checkout.placingHelp"), "ink"];
    case "unknown":
      return [ClockIcon, t("checkout.confirming"), t("checkout.confirmingHelp"), "ink"];
    case "charge-check":
      return [Spinner, t("checkout.chargedChecking"), t("checkout.chargedCheckingHelp"), "ink"];
    case "charged":
      return [
        CircleAlertIcon,
        t(state.held ? "checkout.chargedHeld" : "checkout.charged"),
        t(state.told ? "checkout.chargedTold" : "checkout.chargedTelling"),
        "destructive",
      ];
    case "busy":
      return [TriangleAlertIcon, t("checkout.placeBusy"), t("checkout.placeBusyHelp"), "warning"];
    case "failed": {
      // Magento's own words, when it gave any, then what to do.
      const body = [sentence(state.message), t("checkout.placeFailedHelp")]
        .filter(Boolean)
        .join(" ");
      return [CircleAlertIcon, t("checkout.placeFailed"), body, "destructive"];
    }
    case "error":
      return [CircleAlertIcon, t("checkout.placeFailed"), state.message, "destructive"];
    case "bank":
      return [Spinner, t("checkout.bankCheck"), t("checkout.bankCheckHelp"), "ink"];
    case "unfinished": {
      const body = `${t("checkout.finishOpenHelp")} ${t("checkout.finishNotCharged")}`;
      return [ClockIcon, t("checkout.finishOpen"), body, "ink"];
    }
    case "checking":
      return [ClockIcon, t("checkout.finishChecking"), t("checkout.finishCheckingHelp"), "ink"];
    case "refused":
      return [
        CircleAlertIcon,
        t("checkout.finishRefused"),
        t("checkout.finishRefusedHelp"),
        "destructive",
      ];
    case "received":
      return [ClockIcon, t("checkout.finishReceived"), t("checkout.finishReceivedHelp"), "ink"];
  }
}

/** Magento's words as a sentence: some of its messages end without a full stop. */
function sentence(message: string | null): string | null {
  return message && /[\p{L}\p{N})"”]$/u.test(message.trim()) ? `${message.trim()}.` : message;
}

export function PlacementNote({ state }: { state: PlacementNoteState }) {
  const t = useTranslator();
  const [Icon, title, body, tone] = noteParts(state, t);
  const alert = tone !== "ink";
  return (
    <div
      data-slot="checkout-placement-note"
      data-state={state.kind}
      role={alert ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2",
        tone === "destructive" && "text-destructive",
        tone === "warning" && "text-warning",
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="m-0 font-semibold">{title}</p>
        <p className="m-0 text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}
