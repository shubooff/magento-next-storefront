import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readConfirmation } from "@/lib/order/read";
import type { OrderPaymentStatus } from "@/lib/order/types";
import { seal } from "@/lib/session/seal";
import { storeFromHost } from "@/lib/store/request";

// What the confirmation says of a card order's payment (spec 06 section 7, D-223): Magento's and
// Stripe's answer decides, asked only for the order the sealed `sf_payment_<number>` cookie holds; what Stripe
// reported in the browser chooses words when there is no answer, and nothing else.

const SECRET = "s".repeat(40);
const NUMBER = "000000042";
const jar = new Map<string, string>();

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
  headers: async () => new Headers({ host: "shop.test:3000", "user-agent": "UA" }),
}));

type Call = { operation: string; variables: Record<string, unknown>; token: string | null };
const calls: Call[] = [];
let method: string;
let payment: () => Response;

const answered =
  (status: OrderPaymentStatus, number: string | null = NUMBER) =>
  () =>
    Response.json({ data: { orderPaymentByCartId: { status, order_number: number } } });

beforeEach(() => {
  calls.length = 0;
  jar.clear();
  method = "stripe_payments";
  payment = answered("PAID");
  vi.stubEnv("STOREFRONT_ORIGIN", "http://shop.test:3000");
  vi.stubEnv("STORE_CURRENCY", "USD");
  vi.stubEnv("SESSION_SEAL_SECRET", SECRET);
  vi.stubEnv("MAGENTO_GRAPHQL_URL", "http://api.shop.test:8180/graphql");
  vi.stubEnv("MAGENTO_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("MAGENTO_MEDIA_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("ORIGIN_SECRET", "a".repeat(64));
  vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { query: string; variables: Call["variables"] };
    const operation = /(?:query|mutation)\s+(\w+)/.exec(body.query)?.[1] ?? "";
    calls.push({
      operation,
      variables: body.variables,
      token: new Headers(init.headers).get("authorization")?.replace(/^Bearer /, "") ?? null,
    });
    if (operation === "OrderPaymentStatus") return payment();
    const order = {
      number: NUMBER,
      order_date: "20/12/2026 10:00:00",
      status: "Pending Payment",
      available_actions: ["CANCEL"],
      total: { grand_total: { value: 60, currency: "USD" }, discounts: [] },
      shipping_address: null,
      billing_address: null,
      shipments: [],
      credit_memos: [],
      items: [],
      shipping_method: null,
      payment_methods: [{ name: "Card", type: method }],
      payment_instructions: null,
      email: "anna.berg@example.com",
      is_virtual: false,
    };
    return Response.json({
      data:
        operation === "GuestOrderByToken"
          ? { guestOrderByToken: order }
          : { customer: { orders: { items: [order] } } },
    });
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const expiresAt = () => Math.floor(Date.now() / 1000) + 1800;
async function hold(name: string, data: unknown) {
  jar.set(name, await seal(name, data, { secret: SECRET, expiresAt: expiresAt() }));
}
const store = storeFromHost("shop.test:3000")!;
const placed = {
  number: NUMBER,
  cartId: "masked-cart",
  store: store.code,
  customerId: null as number | null,
  reported: false,
};

async function shown(cookie: Partial<typeof placed> | null = {}): Promise<string> {
  await hold("sf_guest_order", { number: NUMBER, token: "t" });
  if (cookie) await hold(`sf_payment_${NUMBER}`, { ...placed, ...cookie });
  const read = await readConfirmation(store, NUMBER);
  return read.kind === "order" ? read.payment : read.kind;
}

describe("a card order's confirmation", () => {
  it.each([
    ["PAID", "settled", "settled"],
    ["RECEIVED", "confirming", "confirming"],
    ["UNPAID", "unfinished", "unfinished"],
    ["CANCELED", "canceled", "canceled"],
    ["UNKNOWN", "settled", "confirming"],
  ] as const)("%s reads %s, and %s once Stripe reported success", async (status, plain, hinted) => {
    payment = answered(status);
    expect(await shown()).toBe(plain);
    expect(await shown({ reported: true })).toBe(hinted);
  });

  it("asks by the cookie's cart, without a token for a guest", async () => {
    await shown();
    expect(calls.at(-1)).toEqual({
      operation: "OrderPaymentStatus",
      variables: { cartId: "masked-cart" },
      token: null,
    });
  });

  it("never asks for the client secret", async () => {
    const seen: string[] = [];
    const fetched = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
      seen.push(String(init.body));
      return fetched(url, init);
    });
    await shown();
    expect(seen.join("\n")).not.toContain("client_secret");
  });

  it("shows the order when the payment's state cannot be read", async () => {
    payment = () => new Response("down", { status: 503 });
    expect(await shown()).toBe("settled");
    expect(await shown({ reported: true })).toBe("confirming");
  });

  it("says nothing of the payment once Magento no longer answers by the cart", async () => {
    payment = () =>
      Response.json({
        errors: [
          {
            message: "Could not find a cart",
            extensions: { category: "graphql-no-such-entity" },
          },
        ],
        data: null,
      });
    expect(await shown()).toBe("settled");
    expect(await shown({ reported: true })).toBe("settled");
  });

  it("does not take the state of another order for this one's", async () => {
    payment = answered("PAID", "000000099");
    expect(await shown()).toBe("settled");
  });

  it.each([
    ["no payment cookie", null],
    ["a cookie of another order", { number: "000000041" }],
    ["a cookie of another store view", { store: "other" }],
    ["a customer's cookie without their session", { customerId: 7 }],
  ] as const)("asks nothing with %s", async (_name, cookie) => {
    expect(await shown(cookie)).toBe("settled");
    expect(calls.map((call) => call.operation)).toEqual(["GuestOrderByToken"]);
  });

  it("asks with the customer's token for the customer's own order", async () => {
    await hold("sf_session", { token: "customer-token", expiresAt: expiresAt(), customerId: 7 });
    await hold(`sf_payment_${NUMBER}`, { ...placed, customerId: 7 });
    payment = answered("RECEIVED");
    await expect(readConfirmation(store, NUMBER)).resolves.toMatchObject({
      payment: "confirming",
      order: { canCancel: false },
    });
    expect(calls.at(-1)).toMatchObject({
      operation: "OrderPaymentStatus",
      token: "customer-token",
    });
  });

  it("asks nothing for another payment method", async () => {
    method = "banktransfer";
    expect(await shown()).toBe("settled");
    expect(calls.map((call) => call.operation)).toEqual(["GuestOrderByToken"]);
  });
});
