"use client";

import { lazy, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import type { PaymentFormProps } from "@/lib/checkout/payment/types";

// The card's form (the board `CheckoutStates-payment`, "card form loading"; spec 06 section 5.4). Its
// code and Stripe's script load only once a card is chosen, or asked for again after a failed check.

const StripeForm = lazy(() => import("./stripe-form"));

/** The form's place while Stripe draws it: its three rows of fields. */
export function CardFormLoading() {
  return (
    <div data-slot="card-form-loading" aria-hidden="true" className="flex flex-col gap-2">
      {/* placeholder-exception: stands for fields in the provider's own frame, whose text the shop never draws */}
      <Skeleton className="h-9 w-full" />
      {/* placeholder-exception: stands for fields in the provider's own frame, whose text the shop never draws */}
      <Skeleton className="h-9 w-full" />
      {/* placeholder-exception: stands for fields in the provider's own frame, whose text the shop never draws */}
      <Skeleton className="h-9 w-full" />
    </div>
  );
}

export function CardForm(props: PaymentFormProps) {
  return (
    <Suspense fallback={<CardFormLoading />}>
      <StripeForm {...props} />
    </Suspense>
  );
}
