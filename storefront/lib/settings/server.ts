import { cacheLife } from "next/cache";

import { orThrow, settle } from "@/lib/cache/failure";
import type { Settled } from "@/lib/cache/failure";
import { tagConfig } from "@/lib/cache/tags";
import type { StoreContext } from "@/lib/store/request";

import { fetchPaymentSettings, fetchStripeSettings } from "./operations";
import type { PaymentSettings, StripeSettings } from "./types";

/** The payment step's agreements and instructions (spec 06 section 2: cached, tagged `tagConfig`). */
export async function getPaymentSettings(store: StoreContext): Promise<PaymentSettings> {
  return orThrow(await cachedPaymentSettings(store));
}

async function cachedPaymentSettings(store: StoreContext): Promise<Settled<PaymentSettings>> {
  "use cache: remote";
  cacheLife("config");
  tagConfig(store);
  return settle(fetchPaymentSettings(store));
}

/** Stripe's publishable key and language for the card form (spec 06 section 5.4), null without one. */
export async function getStripeSettings(store: StoreContext): Promise<StripeSettings | null> {
  return orThrow(await cachedStripeSettings(store));
}

async function cachedStripeSettings(store: StoreContext): Promise<Settled<StripeSettings | null>> {
  "use cache: remote";
  cacheLife("config");
  tagConfig(store);
  return settle(fetchStripeSettings(store));
}
