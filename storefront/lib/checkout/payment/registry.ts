import { offlineAdapter } from "./offline/adapter";
import { stripeAdapter } from "./stripe/adapter";
import type { PaymentAdapter, PaymentMethodInput } from "./types";

// The payment adapters registered in the build (spec 06, section 5). Magento's configuration
// decides which of their methods a store offers; a method Magento returns with no adapter here is
// not shown (`paymentAdapterFor` answers null, and the caller logs it). Nor is one whose adapter
// takes the payment itself (any kind but `none`) and has no form yet: there would be nothing to pay
// with, and an order nobody can pay.

/** A registered adapter: its result is parsed again by its own strict schema before it is mapped. */
export type RegisteredPaymentAdapter = Omit<PaymentAdapter, "toPaymentInput"> & {
  readonly toPaymentInput: (result: unknown) => PaymentMethodInput;
};

function register<Result>(adapter: PaymentAdapter<Result>): RegisteredPaymentAdapter {
  return {
    ...adapter,
    toPaymentInput: (result) => adapter.toPaymentInput(adapter.result.parse(result)),
  };
}

export const PAYMENT_ADAPTERS: readonly RegisteredPaymentAdapter[] = [
  register(offlineAdapter),
  register(stripeAdapter),
];

function canBeOffered({ manifest, form }: RegisteredPaymentAdapter): boolean {
  return manifest.kind === "none" || form !== undefined;
}

export function paymentAdapterFor(
  methodCode: string,
  adapters: readonly RegisteredPaymentAdapter[] = PAYMENT_ADAPTERS,
): RegisteredPaymentAdapter | null {
  const adapter = adapters.find((a) => a.manifest.methodCodes.includes(methodCode));
  return adapter && canBeOffered(adapter) ? adapter : null;
}
