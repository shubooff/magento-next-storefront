// The fixture origin's control endpoints (tests/fixtures/server.mjs). Only for "fixture-origin".
// Tests run in parallel against one origin, so they count and inject per operation and variables.

import { ProductDocument } from "@/lib/graphql/graphql";
import { testEnv } from "./env";

function origin(): string {
  const value = process.env.FIXTURES_ORIGIN;
  if (!value)
    throw new Error("FIXTURES_ORIGIN is not set; run with `pnpm test:e2e --origin=fixtures`");
  return value;
}

/** The same canonical JSON as the server's, so keys match. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** How many requests the origin has answered for this operation with exactly these variables. */
export async function requestCount(
  operation: string,
  variables: Record<string, unknown>,
): Promise<number> {
  const state = (await (await fetch(`${origin()}/__fixtures/state`)).json()) as {
    requests: Record<string, number>;
  };
  return state.requests[`${operation} ${canonical(variables)}`] ?? 0;
}

/** The next `times` requests for the operation with these variables answer 200 with `errors[]`. */
export async function injectError(
  operation: string,
  variables: Record<string, unknown>,
  times = 1,
): Promise<void> {
  const url = new URL(`${origin()}/__fixtures/inject`);
  url.searchParams.set("operation", operation);
  url.searchParams.set("variables", JSON.stringify(variables));
  url.searchParams.set("times", String(times));
  const response = await fetch(url, { method: "POST" });
  if (!response.ok) throw new Error(`inject ${operation}: ${response.status}`);
}

/**
 * The next `times` requests for the operation with these variables answer 200 with `data`, until
 * `removeInjection` takes it back, or `removeOwnedInjections` when it was given an `owner`. With
 * `token`, only the requests of the customer whose session holds it (`setSessionCookie`), so specs
 * that run in parallel never answer each other's customer.
 */
export async function injectData(
  operation: string,
  variables: Record<string, unknown>,
  data: unknown,
  times = 1,
  owner?: string,
  token?: string,
): Promise<void> {
  const url = new URL(`${origin()}/__fixtures/inject`);
  url.searchParams.set("operation", operation);
  url.searchParams.set("variables", JSON.stringify(variables));
  url.searchParams.set("times", String(times));
  if (owner) url.searchParams.set("owner", owner);
  if (token) url.searchParams.set("token", token);
  const response = await fetch(url, { method: "POST", body: JSON.stringify({ data }) });
  if (!response.ok) throw new Error(`inject ${operation}: ${response.status}`);
}

/**
 * The next `times` requests for the operation with these variables answer 200 with these
 * `errors[]`: Magento's own refusal of an input, which the origin never records.
 */
export async function injectErrors(
  operation: string,
  variables: Record<string, unknown>,
  errors: readonly { message: string; extensions?: Record<string, unknown> }[],
  times = 1,
  token?: string,
): Promise<void> {
  const url = new URL(`${origin()}/__fixtures/inject`);
  url.searchParams.set("operation", operation);
  url.searchParams.set("variables", JSON.stringify(variables));
  url.searchParams.set("times", String(times));
  if (token) url.searchParams.set("token", token);
  const response = await fetch(url, { method: "POST", body: JSON.stringify({ errors }) });
  if (!response.ok) throw new Error(`inject ${operation}: ${response.status}`);
}

/**
 * From now on (for `times` requests) the operation with these variables answers this, in place of
 * what was injected for it before. One step at the origin: a page that asks meanwhile, by itself or
 * after a press, gets the old answer or the new one, never none.
 */
export async function replaceAnswer(
  operation: string,
  variables: Record<string, unknown>,
  answer: { data: unknown } | { errors: readonly unknown[] },
  times: number,
): Promise<void> {
  const url = new URL(`${origin()}/__fixtures/inject`);
  url.searchParams.set("operation", operation);
  url.searchParams.set("variables", JSON.stringify(variables));
  url.searchParams.set("times", String(times));
  url.searchParams.set("replace", "1");
  const response = await fetch(url, { method: "POST", body: JSON.stringify(answer) });
  if (!response.ok) throw new Error(`replace ${operation}: ${response.status}`);
}

/**
 * Removes the injections for the operation with these variables that are not used up: the ones for
 * `token`, or without it the ones for any customer, never those another spec keeps for its own.
 */
export async function removeInjection(
  operation: string,
  variables: Record<string, unknown>,
  token?: string,
): Promise<void> {
  const url = new URL(`${origin()}/__fixtures/inject`);
  url.searchParams.set("operation", operation);
  url.searchParams.set("variables", JSON.stringify(variables));
  if (token) url.searchParams.set("token", token);
  const response = await fetch(url, { method: "DELETE" });
  if (!response.ok) throw new Error(`remove injection ${operation}: ${response.status}`);
}

/**
 * Removes what `injectData` was given under `owner`, and leaves the answers that specs running at
 * the same time injected for the same operations.
 */
export async function removeOwnedInjections(owner: string): Promise<void> {
  const url = new URL(`${origin()}/__fixtures/inject`);
  url.searchParams.set("owner", owner);
  const response = await fetch(url, { method: "DELETE" });
  if (!response.ok) throw new Error(`remove the injections of ${owner}: ${response.status}`);
}

/**
 * Magento's refusal of a coupon code on a cart (P5-1), as local Magento 2.4.9 answers an unknown or
 * expired code: `applyCouponToCart` null with a no-such-entity error.
 */
export async function injectCouponRefusal(cartId: string, code: string): Promise<void> {
  await injectErrors("ApplyCoupon", { cartId, code }, [
    {
      message: "The coupon code isn't valid. Verify the code and try again.",
      extensions: { category: "graphql-no-such-entity" },
    },
  ]);
}

/**
 * The configurable option value UIDs of a product, by option label then value label, read from the
 * same `Product` request the storefront sends — its recording in replay, Magento while recording — so
 * a catalogue reinstall that renumbers the options cannot break the tests (#800). No option UID is
 * written into a test; it is always looked up by its human label.
 */
export async function configurableValueUids(
  urlKey: string,
): Promise<Map<string, Map<string, string>>> {
  const response = await fetch(`${origin()}/graphql`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Store: "default",
      "Content-Currency": testEnv("STORE_CURRENCY", "USD"),
    },
    body: JSON.stringify({
      query: ProductDocument.toString(),
      variables: { urlKey },
    }),
  });
  if (!response.ok)
    throw new Error(`Product ${urlKey}: ${response.status} ${await response.text()}`);
  const body = (await response.json()) as {
    data?: { products?: { items?: ConfigurableItem[] } };
  };
  const product = (body.data?.products?.items ?? []).find((item) =>
    Array.isArray(item.configurable_options),
  );
  if (!product?.configurable_options) throw new Error(`no configurable options for ${urlKey}`);
  return new Map(
    product.configurable_options.map((option) => [
      option.label,
      new Map(option.values.map((value) => [value.label, value.uid])),
    ]),
  );
}

type ConfigurableItem = {
  configurable_options?: { label: string; values: { label: string; uid: string }[] }[];
};

/** The Linen Wrap Dress's selected-options UIDs for a colour and size, in the order the buy box sends (size, colour). */
export async function dressSelection(colour: string, size = "S"): Promise<string[]> {
  const options = await configurableValueUids("linen-wrap-dress");
  const sizeUid = options.get("Size")?.get(size);
  const colourUid = options.get("Colour")?.get(colour);
  if (!sizeUid || !colourUid)
    throw new Error(`dress option missing: Colour ${colour}, Size ${size}`);
  return [sizeUid, colourUid];
}
