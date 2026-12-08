import { env } from "@/lib/config/env";

// The store is Magento's store view code (spec 02, section 4). It never appears in a public URL.

declare const storeBrand: unique symbol;

export type StoreContext = {
  readonly code: string;
  /** Sent as Content-Currency; from the deployment's configuration, never from code (D-045). */
  readonly currency: string;
  readonly [storeBrand]: true;
};

const DEFAULT_STORE_CODE = "default";

export const storeCodes: readonly string[] = Object.freeze([DEFAULT_STORE_CODE]);

// Host names (lowercase, without port) of stores other than the default. Unknown hosts, such as
// previews and local development, are the default store.
const STORE_BY_HOST: ReadonlyMap<string, string> = new Map();

/** Throws on a code that is not a store of this deployment, and when STORE_CURRENCY is invalid. */
export function storeFromCode(code: string): StoreContext {
  if (!storeCodes.includes(code)) throw new Error(`Unknown store code: ${JSON.stringify(code)}`);
  return Object.freeze({ code, currency: env.storeCurrency }) as StoreContext;
}

function hostName(host: string): string {
  const trimmed = host.trim().toLowerCase();
  const bracketed = /^\[[^\]]*\]/.exec(trimmed);
  if (bracketed) return bracketed[0];
  const colon = trimmed.indexOf(":");
  const name = colon === -1 ? trimmed : trimmed.slice(0, colon);
  return name.endsWith(".") ? name.slice(0, -1) : name;
}

/** The store for a request's `Host` header; an unknown or missing host is the default store. */
export function storeFromHost(host: string | null | undefined): StoreContext {
  const code = host ? STORE_BY_HOST.get(hostName(host)) : undefined;
  return storeFromCode(code ?? DEFAULT_STORE_CODE);
}
