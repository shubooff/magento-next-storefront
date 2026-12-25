import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearSession,
  readCartCookie,
  readEarlierOrder,
  readGuestOrder,
  readPaymentCookie,
  writeCartCookie,
  writeEarlierOrder,
  writePaymentCookie,
  writeSession,
} from "@/lib/session/cookies";

// The placement's Server Actions (P6-7; spec 06 section 5.2, rule 16 of spec 00), called directly,
// as a browser that skips the page's own checks would: a stubbed Magento (fetch), an in-memory
// cookie jar and an in-memory placement store in Redis's place. The strict schema, the bot check,
// the cookie's cart only, the method checked against Magento's for this quote, the agreements, one
// `placeOrder`, and the order found by `orderByCartId` after a lost answer.

type Options = Record<string, unknown>;
const jar = vi.hoisted(() => new Map<string, { value: string; options?: Options }>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const entry = jar.get(name);
      return entry ? { name, value: entry.value } : undefined;
    },
    getAll: () => [...jar].map(([name, { value }]) => ({ name, value })),
    set: (name: string, value: string, options?: Options) => jar.set(name, { value, options }),
    delete: (name: string) => jar.delete(name),
  }),
  headers: async () =>
    new Headers({ host: "shop.test:3000", "user-agent": "UA", "x-forwarded-for": "203.0.113.9" }),
}));
const bot = vi.hoisted(() => ({ human: true }));
vi.mock("@/lib/platform/bot-check", () => ({ isHuman: async () => bot.human }));
const settings = vi.hoisted(() => ({ agreements: [{ id: 1, checkboxText: "I agree." }] }));
vi.mock("@/lib/settings/server", () => ({
  getPaymentSettings: async () => ({ ...settings, checkPayableTo: null, checkSendTo: null }),
}));
vi.mock("@/lib/store/server", () => ({ getStoreConfig: async () => ({ locale: "en-US" }) }));
const sales = vi.hoisted(() => ({ paused: false }));
vi.mock("@/lib/platform/maintenance", () => ({ salesPaused: async () => sales.paused }));
const redis = vi.hoisted(() => ({ entries: new Map<string, string>(), down: false }));
vi.mock("@/lib/checkout/placement-store", async () => {
  const { PlacementStoreUnavailable } = await import("@/lib/checkout/placement");
  const guard = () => {
    if (redis.down) throw new PlacementStoreUnavailable("down");
  };
  return {
    redisPlacementStore: {
      read: async (key: string) => (guard(), redis.entries.get(key) ?? null),
      write: async (key: string, value: string) => {
        guard();
        redis.entries.set(key, value);
      },
      withLock: async <T>(key: string, _ttl: number, fn: () => Promise<T>) => {
        guard();
        if (redis.entries.has(key)) return { acquired: false };
        redis.entries.set(key, "held");
        try {
          return { acquired: true, result: await fn() };
        } finally {
          redis.entries.delete(key);
        }
      },
    },
  };
});

const { checkoutPlacementStatus, finishCardPayment, placeCheckoutOrder } =
  await import("@/lib/checkout/action");
const { readCheckout } = await import("@/lib/checkout/read");
const { requestStore } = await import("@/lib/session/context");
const { sealCheckoutTab } = await import("@/lib/checkout/tab");

type Call = { operation: string; variables: Record<string, unknown> };
const calls: Call[] = [];
let answers: Record<string, (variables: Record<string, unknown>) => unknown>;

const NOW = Date.UTC(2026, 11, 20, 12);

const ADDRESS = {
  firstname: "Anna",
  lastname: "Berg",
  company: null,
  street: ["24 Harbour Street"],
  city: "Portland",
  region: { code: "OR", label: "Oregon", region_id: 49 },
  postcode: "97204",
  country: { code: "US", label: "United States" },
  telephone: "+1 503 555 0142",
  vat_id: null,
  customer_address_uid: null,
};
const FREE = {
  carrier_code: "freeshipping",
  method_code: "freeshipping",
  carrier_title: "Free shipping",
  method_title: "Orders over $100",
  available: true,
  amount: { value: 0, currency: "USD" },
};

/** The quote with steps 1 and 2 done and Magento's two offline methods. */
const QUOTE = {
  total_quantity: 1,
  applied_coupons: null,
  email: "anna@example.com",
  is_virtual: false,
  shipping_addresses: [
    { ...ADDRESS, available_shipping_methods: [FREE], selected_shipping_method: FREE },
  ],
  billing_address: ADDRESS,
  available_payment_methods: [
    { code: "banktransfer", title: "Bank transfer" },
    { code: "cashondelivery", title: "Cash on delivery" },
  ],
  selected_payment_method: { code: "" },
  itemsV2: {
    items: [
      {
        __typename: "SimpleCartItem",
        uid: "MQ==",
        quantity: 1,
        errors: null,
        product: {
          sku: "E2E-SIMPLE",
          name: "E2E Simple",
          url_key: "e2e-simple",
          small_image: null,
        },
        prices: { price_including_tax: { value: 125 }, row_total_including_tax: { value: 125 } },
        customizable_options: [],
      },
    ],
  },
  prices: {
    subtotal_including_tax: { value: 125 },
    discounts: null,
    grand_total: { value: 125 },
  },
};

const PLACED = {
  data: { placeOrder: { errors: [], orderV2: { number: "000000101", token: "tok" } } },
};

/** The cart's total once the payment method is set. */
let methodTotal: number | null = 125;

/** The companion's answer for an order placed with another method. */
const NOT_A_CARD = {
  status: "NO_PAYMENT",
  order_number: "000000101",
  grand_total: null,
  billing_country: null,
  client_secret: null,
};

beforeEach(() => {
  jar.clear();
  calls.length = 0;
  redis.entries.clear();
  redis.down = false;
  methodTotal = 125;
  tab = "";
  sales.paused = false;
  bot.human = true;
  settings.agreements = [{ id: 1, checkboxText: "I agree." }];
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("VERCEL_TARGET_ENV", undefined);
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubEnv("CI", undefined);
  vi.stubEnv("STOREFRONT_ORIGIN", "http://shop.test:3000");
  vi.stubEnv("STORE_CURRENCY", "USD");
  vi.stubEnv("SESSION_SEAL_SECRET", "s".repeat(40));
  vi.stubEnv("MAGENTO_GRAPHQL_URL", "http://api.shop.test:8180/graphql");
  vi.stubEnv("MAGENTO_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("MAGENTO_MEDIA_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("ORIGIN_SECRET", "a".repeat(64));
  vi.stubEnv("REDIS_URL", "redis://127.0.0.1:6380");
  answers = {
    CheckoutCart: () => ({ data: { cart: QUOTE } }),
    SetCheckoutPaymentMethod: (v) => ({
      data: {
        setPaymentMethodOnCart: {
          cart: {
            selected_payment_method: { code: (v.method as { code: string }).code },
            prices: { grand_total: { value: methodTotal } },
          },
        },
      },
    }),
    PlaceCheckoutOrder: () => PLACED,
    OrderByCartId: () => ({ data: { orderByCartId: { status: "NOT_PLACED", order: null } } }),
    OrderPayment: () => ({ data: { orderPaymentByCartId: NOT_A_CARD } }),
    LostPayment: () => ({
      data: { orderPaymentByCartId: { status: "NO_PAYMENT", shop_told: null } },
    }),
  };
  vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as {
      operationName: string;
      variables: Record<string, unknown>;
    };
    calls.push({ operation: body.operationName, variables: body.variables });
    const answer = answers[body.operationName];
    if (!answer) throw new Error(`unexpected ${body.operationName}`);
    return Response.json(answer(body.variables));
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** The open page's sealed cart, as `readCheckout` gives it to the page. */
let tab = "";
const place = (input: object) => placeCheckoutOrder({ tab, ...input });
const status = () => checkoutPlacementStatus({ tab });

const guest = async () => {
  await writeCartCookie({ cartId: "mine", owner: "guest", store: "default" });
  tab = await sealCheckoutTab({ cartId: "mine", store: "default", customerId: null });
};
const customer = async () => {
  await writeSession({ token: "t.o.k", expiresAt: NOW / 1000 + 86_400, customerId: 42 });
  await writeCartCookie({ cartId: "theirs", owner: "customer", store: "default" });
  tab = await sealCheckoutTab({ cartId: "theirs", store: "default", customerId: 42 });
};
const sent = (operation: string) => calls.filter((call) => call.operation === operation);
const BANK = { payment: { code: "banktransfer" }, agreements: [1] };

/** The state the cart's placement is recorded in, if any. */
const recorded = () => {
  const value = redis.entries.get("checkout:placement:default:mine");
  return value === undefined ? null : (JSON.parse(value) as { state: string }).state;
};

describe("a guest who signed in while the outcome is open (#74)", () => {
  it("finds the checkout waiting on that order, which it leads to once Magento has it", async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => {
      throw new Error("the connection broke");
    };
    await place(BANK);
    await writeSession({ token: "t.o.k", expiresAt: NOW / 1000 + 86_400, customerId: 42 });
    const state = await readCheckout(await requestStore());
    expect(state).toMatchObject({ kind: "placement", state: "unknown" });
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: "000000101", token: "tok" } } },
    });
    await expect(
      checkoutPlacementStatus({ tab: state.kind === "placement" ? state.tab : "" }),
    ).resolves.toEqual({ ok: true, next: "/checkout/confirmation/000000101" });
  });
});

describe("while sales are paused (maintenance, or an open circuit; P7-7)", () => {
  const lostAnswer = async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => {
      throw new Error("the connection broke");
    };
    await expect(place(BANK)).resolves.toEqual({
      ok: false,
      reason: "pending",
      state: "unknown",
    });
    calls.length = 0;
  };

  it("sends no new order and records nothing", async () => {
    await guest();
    sales.paused = true;
    await expect(place(BANK)).resolves.toEqual({ ok: false, reason: "unavailable" });
    expect(calls).toEqual([]);
    expect(recorded()).toBeNull();
  });

  it("never answers an unknown placement as one that was not placed", async () => {
    await lostAnswer();
    sales.paused = true;
    await expect(place(BANK)).resolves.toEqual({
      ok: false,
      reason: "pending",
      state: "unknown",
    });
    expect(calls).toEqual([]);
    expect(recorded()).toBe("unknown");
  });

  it("still asks Magento whether the order exists, and finds it", async () => {
    await lostAnswer();
    sales.paused = true;
    await expect(status()).resolves.toMatchObject({ reason: "pending" });
    expect(sent("OrderByCartId")).toHaveLength(1);
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: "000000101", token: "tok" } } },
    });
    await expect(status()).resolves.toMatchObject({
      ok: true,
      next: "/checkout/confirmation/000000101",
    });
  });

  it("finishes an order whose placement began before the pause", async () => {
    await guest();
    answers.SetCheckoutPaymentMethod = (v) => {
      sales.paused = true;
      return {
        data: {
          setPaymentMethodOnCart: {
            cart: {
              selected_payment_method: { code: (v.method as { code: string }).code },
              prices: { grand_total: { value: methodTotal } },
            },
          },
        },
      };
    };
    await expect(place(BANK)).resolves.toMatchObject({ ok: true });
  });

  // D-207: a tab whose cart is no longer the visitor's only reads how its order ended.
  it("still leads a second tab to the order, recorded or found in Magento, and sends none", async () => {
    await guest();
    await place(BANK);
    calls.length = 0;
    sales.paused = true;
    const confirmation = { ok: true, next: "/checkout/confirmation/000000101" };
    await expect(place(BANK)).resolves.toEqual(confirmation);
    await expect(status()).resolves.toEqual(confirmation);
    expect(calls).toEqual([]);

    sales.paused = false;
    redis.entries.clear();
    await lostAnswer();
    await writeCartCookie({ cartId: "next", owner: "guest", store: "default" });
    sales.paused = true;
    await expect(place(BANK)).resolves.toMatchObject({ reason: "pending", state: "unknown" });
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: "000000101", token: "tok" } } },
    });
    await expect(status()).resolves.toEqual(confirmation);
    expect(calls.map((call) => call.operation)).toEqual(["OrderByCartId", "OrderByCartId"]);
  });
});

describe("placeCheckoutOrder", () => {
  it("places a guest's order once: the method, placeOrder, the cart cookie gone, the guest order kept", async () => {
    await guest();
    await expect(place(BANK)).resolves.toEqual({
      ok: true,
      next: "/checkout/confirmation/000000101",
    });
    expect(calls.map((call) => [call.operation, call.variables])).toEqual([
      ["CheckoutCart", { cartId: "mine" }],
      ["SetCheckoutPaymentMethod", { cartId: "mine", method: { code: "banktransfer" } }],
      ["PlaceCheckoutOrder", { cartId: "mine" }],
    ]);
    expect(await readCartCookie()).toBeNull();
    expect(await readGuestOrder()).toEqual({ number: "000000101", token: "tok" });
    // Pressed again (a second tab): the order is known, nothing is sent.
    calls.length = 0;
    await guest();
    await expect(place(BANK)).resolves.toMatchObject({ ok: true });
    expect(calls).toEqual([]);
  });

  it("places a signed-in customer's order with the token and keeps no guest order", async () => {
    await customer();
    await expect(
      place({ payment: { code: "cashondelivery" }, agreements: [1] }),
    ).resolves.toMatchObject({ ok: true });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
    expect(await readGuestOrder()).toBeNull();
  });

  it("refuses input outside the strict schema before anything else", async () => {
    await guest();
    for (const input of [
      { payment: { code: "card" }, agreements: [] },
      { payment: { code: "banktransfer", extra: 1 }, agreements: [] },
      { payment: { code: "banktransfer" }, agreements: ["1"] },
      { payment: { code: "banktransfer" }, agreements: [], cartId: "someone-else" },
      null,
    ]) {
      await expect(placeCheckoutOrder(input && { tab, ...input })).resolves.toMatchObject({
        ok: false,
        reason: "invalid",
      });
    }
    expect(calls).toEqual([]);
  });

  it("refuses a request the bot check calls a bot, with nothing sent", async () => {
    await guest();
    bot.human = false;
    await expect(place(BANK)).resolves.toEqual({ ok: false, reason: "bot" });
    expect(calls).toEqual([]);
  });

  it("refuses a method Magento does not offer for this quote", async () => {
    await guest();
    await expect(place({ payment: { code: "checkmo" }, agreements: [1] })).resolves.toEqual({
      ok: false,
      reason: "invalid",
      field: "payment",
    });
    expect(sent("SetCheckoutPaymentMethod")).toEqual([]);
    expect(sent("PlaceCheckoutOrder")).toEqual([]);
  });

  it("refuses an agreement not ticked", async () => {
    await guest();
    await expect(place({ payment: { code: "banktransfer" }, agreements: [] })).resolves.toEqual({
      ok: false,
      reason: "invalid",
      field: "agreements",
    });
    expect(sent("PlaceCheckoutOrder")).toEqual([]);
  });

  it("refuses a quote whose steps are not done", async () => {
    await guest();
    answers.CheckoutCart = () => ({
      data: {
        cart: {
          ...QUOTE,
          shipping_addresses: [
            { ...ADDRESS, available_shipping_methods: [FREE], selected_shipping_method: null },
          ],
        },
      },
    });
    await expect(place(BANK)).resolves.toEqual({
      ok: false,
      reason: "invalid",
      field: "steps",
    });
    expect(sent("PlaceCheckoutOrder")).toEqual([]);
  });

  it("acts only on the cookie's cart: none, or a customer's without the session, is gone", async () => {
    await guest();
    jar.clear();
    await expect(place(BANK)).resolves.toEqual({ ok: false, reason: "gone" });
    await customer();
    jar.delete("sf_session");
    await expect(place(BANK)).resolves.toEqual({ ok: false, reason: "gone" });
    // A page's cart this server did not seal, or a copy of a cookie, is none.
    await guest();
    for (const forged of ["mine", jar.get("sf_cart")!.value, `${tab}x`, ""]) {
      await expect(placeCheckoutOrder({ ...BANK, tab: forged })).resolves.toEqual({
        ok: false,
        reason: "gone",
      });
    }
    expect(calls).toEqual([]);
  });

  it("shows Magento's refusal and lets the shopper try again", async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => ({
      data: {
        placeOrder: {
          errors: [
            {
              code: "UNABLE_TO_PLACE_ORDER",
              message: "Product that you are trying to add is not available.",
            },
          ],
          orderV2: null,
        },
      },
    });
    await expect(place(BANK)).resolves.toEqual({
      ok: false,
      reason: "failed",
      message: "Product that you are trying to add is not available.",
    });
    answers.PlaceCheckoutOrder = () => PLACED;
    await expect(place(BANK)).resolves.toMatchObject({ ok: true });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(2);
  });

  it("asks Magento for the cart's order before it records a refusal: an order saved is placed", async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => ({
      data: {
        placeOrder: {
          errors: [{ code: "UNDEFINED", message: "An observer failed after the order was saved." }],
          orderV2: null,
        },
      },
    });
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: "000000101", token: "tok" } } },
    });
    await expect(place(BANK)).resolves.toEqual({
      ok: true,
      next: "/checkout/confirmation/000000101",
    });
    // A second press finds the order: no second placeOrder.
    await guest();
    await expect(place(BANK)).resolves.toMatchObject({ ok: true });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
    expect(sent("OrderByCartId")).toHaveLength(1);
  });

  it("records a refusal it cannot check with Magento as unknown, and never places again", async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => ({
      data: {
        placeOrder: {
          errors: [{ code: "UNDEFINED", message: "Something failed." }],
          orderV2: null,
        },
      },
    });
    answers.OrderByCartId = () => {
      throw new TypeError("socket hang up");
    };
    await expect(place(BANK)).resolves.toEqual({
      ok: false,
      reason: "pending",
      state: "unknown",
    });
    await expect(place(BANK)).resolves.toMatchObject({ reason: "pending" });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
  });

  it("never sends placeOrder again after a lost answer; the status finds the order", async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => {
      throw new TypeError("socket hang up");
    };
    await expect(place(BANK)).resolves.toEqual({
      ok: false,
      reason: "pending",
      state: "unknown",
    });
    await expect(place(BANK)).resolves.toEqual({
      ok: false,
      reason: "pending",
      state: "unknown",
    });
    await expect(status()).resolves.toEqual({
      ok: false,
      reason: "pending",
      state: "unknown",
    });
    answers.OrderByCartId = () => ({
      data: {
        orderByCartId: { status: "PLACED", order: { number: "000000101", token: "tok" } },
      },
    });
    await expect(status()).resolves.toEqual({
      ok: true,
      next: "/checkout/confirmation/000000101",
    });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
    expect(sent("OrderByCartId")).toHaveLength(2);
    expect(await readGuestOrder()).toEqual({ number: "000000101", token: "tok" });
  });

  it("reads a fault inside Magento as unknown, never as a refusal to place again", async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => ({
      data: { placeOrder: null },
      errors: [{ message: "Internal server error", extensions: { category: "internal" } }],
    });
    await expect(place(BANK)).resolves.toEqual({
      ok: false,
      reason: "pending",
      state: "unknown",
    });
    await expect(place(BANK)).resolves.toMatchObject({ reason: "pending" });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
  });

  it("reads a request refused as asked (the cart, the input) as Magento's refusal", async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => ({
      data: { placeOrder: null },
      errors: [
        { message: "The cart isn't active.", extensions: { category: "graphql-no-such-entity" } },
      ],
    });
    await expect(place(BANK)).resolves.toEqual({
      ok: false,
      reason: "failed",
      message: "The cart isn't active.",
    });
  });

  it("refuses placement and sends nothing when Redis is unreachable", async () => {
    await guest();
    redis.down = true;
    await expect(place(BANK)).resolves.toEqual({ ok: false, reason: "busy" });
    expect(calls).toEqual([]);
  });
});

// The owner, #71 point 6: the tab whose cart another tab has ordered shows the same confirmation.
describe("a second tab, once the first has placed the order", () => {
  const CONFIRMATION = { ok: true, next: "/checkout/confirmation/000000101" };

  it("shows a guest the same confirmation, pressed or waiting, and sends nothing", async () => {
    await guest();
    await place(BANK);
    expect(await readCartCookie()).toBeNull();
    calls.length = 0;
    const kept = jar.get("sf_guest_order")!.value;
    await expect(place(BANK)).resolves.toEqual(CONFIRMATION);
    await expect(status()).resolves.toEqual(CONFIRMATION);
    expect(calls).toEqual([]);
    // The order's cookie is the first tab's: an old tab does not renew its 30 minutes.
    expect(jar.get("sf_guest_order")!.value).toBe(kept);
  });

  it("shows it over a new cart, which it neither places nor clears", async () => {
    await guest();
    await place(BANK);
    calls.length = 0;
    await writeCartCookie({ cartId: "next", owner: "guest", store: "default" });
    await expect(place(BANK)).resolves.toEqual(CONFIRMATION);
    expect(calls).toEqual([]);
    expect(await readCartCookie()).toMatchObject({ cartId: "next" });
  });

  it("shows a customer theirs, and nobody else that order", async () => {
    await customer();
    await place(BANK);
    calls.length = 0;
    await expect(place(BANK)).resolves.toEqual(CONFIRMATION);
    await writeSession({ token: "o.t.h", expiresAt: NOW / 1000 + 86_400, customerId: 7 });
    await expect(place(BANK)).resolves.toEqual({ ok: false, reason: "gone" });
    jar.delete("sf_session");
    await expect(status()).resolves.toEqual({ ok: false, reason: "gone" });
    expect(calls).toEqual([]);
  });

  it("waits while the outcome is unknown and never places, whatever cart the visitor has now", async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => {
      throw new TypeError("socket hang up");
    };
    await place(BANK);
    await writeCartCookie({ cartId: "next", owner: "guest", store: "default" });
    calls.length = 0;
    const waiting = { ok: false, reason: "pending", state: "unknown" };
    await expect(place(BANK)).resolves.toEqual(waiting);
    await expect(status()).resolves.toEqual(waiting);
    expect(sent("PlaceCheckoutOrder")).toEqual([]);
    expect(calls.map((call) => [call.operation, call.variables])).toEqual([
      ["OrderByCartId", { cartId: "mine" }],
      ["OrderByCartId", { cartId: "mine" }],
    ]);
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: "000000101", token: "tok" } } },
    });
    // No tab heard of the order before: this one keeps the guest's order for the confirmation.
    expect(await readGuestOrder()).toBeNull();
    await expect(status()).resolves.toEqual(CONFIRMATION);
    expect(await readGuestOrder()).toEqual({ number: "000000101", token: "tok" });
    expect(await readCartCookie()).toMatchObject({ cartId: "next" });
    // Once those 30 minutes are over, asking again does not bring it back.
    jar.delete("sf_guest_order");
    await expect(status()).resolves.toEqual(CONFIRMATION);
    expect(await readGuestOrder()).toBeNull();
  });

  it("leads a guest who signed in meanwhile to the order, which the drawer then does not tell (#708)", async () => {
    await guest();
    answers.PlaceCheckoutOrder = () => {
      throw new TypeError("socket hang up");
    };
    await place(BANK);
    await writeSession({ token: "o.t.h", expiresAt: NOW / 1000 + 86_400, customerId: 42 });
    await writeEarlierOrder({ cartId: "mine", store: "default", customerId: 42 });
    await expect(status()).resolves.toMatchObject({ reason: "pending" });
    expect(await readEarlierOrder()).not.toBeNull();
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: "000000101", token: "tok" } } },
    });
    await expect(status()).resolves.toEqual(CONFIRMATION);
    expect(await readEarlierOrder()).toBeNull();
    // Another cart's note is not this order's.
    await writeEarlierOrder({ cartId: "other", store: "default", customerId: 42 });
    await status();
    expect(await readEarlierOrder()).toMatchObject({ cartId: "other" });
  });

  it("never places another cart than the one the page shows", async () => {
    await guest();
    await writeCartCookie({ cartId: "next", owner: "guest", store: "default" });
    await expect(place(BANK)).resolves.toEqual({ ok: false, reason: "gone" });
    expect(calls).toEqual([]);
  });

  it("finds nothing once the placement's state has expired, and asks again without Redis", async () => {
    await guest();
    await place(BANK);
    redis.down = true;
    await expect(status()).resolves.toEqual({ ok: false, reason: "busy" });
    redis.down = false;
    vi.setSystemTime(NOW + 24 * 60 * 60 * 1000);
    await expect(status()).resolves.toEqual({ ok: false, reason: "gone" });
  });
});

describe("checkoutPlacementStatus", () => {
  it("answers none for a cart with no placement, and asks Magento nothing", async () => {
    await guest();
    await expect(status()).resolves.toEqual({ ok: false, reason: "none" });
    expect(calls).toEqual([]);
  });
});

// The card half of P6-7 (D-223). Magento places the order first; where its payment stands is only
// ever what the companion answers for the cart in the sealed cookie.
const SECRET = "pi_1_secret_2";
const NUMBER = "000000101";
const CARD = { payment: { code: "stripe_payments", paymentMethod: "pm_1AbC" }, agreements: [1] };
const FINISH = `/checkout?payment=${NUMBER}#check`;
const CONFIRMED = `/checkout/confirmation/${NUMBER}`;

/** The companion's answer about the card order's payment. */
const paymentIs = (paymentStatus: string, number: string | null = NUMBER) => {
  answers.OrderPayment = () => ({
    data: {
      orderPaymentByCartId: {
        status: paymentStatus,
        order_number: number,
        grand_total: { value: 125, currency: "USD" },
        billing_country: "US",
        // Given out whatever the status, to see that only UNPAID passes it on.
        client_secret: SECRET,
      },
    },
  });
};
const refusal = (message: string, code = "UNDEFINED") => ({
  data: { placeOrder: { errors: [{ code, message }], orderV2: null } },
});
const cardCart = async (total: number | null = 125) => {
  await guest();
  tab = await sealCheckoutTab({ cartId: "mine", store: "default", customerId: null, total });
  answers.CheckoutCart = () => ({
    data: {
      cart: {
        ...QUOTE,
        available_payment_methods: [
          ...QUOTE.available_payment_methods,
          { code: "stripe_payments", title: "Card" },
        ],
      },
    },
  });
};
const everything = () => JSON.stringify([[...jar.values()], [...redis.entries.values()]]);

describe("placing an order with a card", () => {
  it("sends Stripe's payment method ID, and leads an unpaid order to the bank's check", async () => {
    await cardCart();
    paymentIs("UNPAID");
    const answered = await place(CARD);
    expect(answered).toEqual({ ok: true, next: FINISH });
    expect(sent("SetCheckoutPaymentMethod")[0]?.variables).toEqual({
      cartId: "mine",
      method: { code: "stripe_payments", stripe_payments: { payment_method: "pm_1AbC" } },
    });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
    expect(await readPaymentCookie(NUMBER)).toEqual({
      number: NUMBER,
      cartId: "mine",
      store: "default",
      customerId: null,
      reported: false,
      finished: false,
    });
    expect(await readCartCookie()).toBeNull();
    // The secret is in no answer, address, cookie or record.
    expect(JSON.stringify(answered)).not.toContain(SECRET);
    expect(everything()).not.toContain("secret");
  });

  it.each([
    ["PAID", CONFIRMED, true],
    ["RECEIVED", CONFIRMED, true],
    ["CANCELED", CONFIRMED, false],
    ["UNKNOWN", FINISH, false],
  ])("leads an order whose payment is %s to %s", async (state, next, reported) => {
    await cardCart();
    paymentIs(state);
    await expect(place(CARD)).resolves.toEqual({ ok: true, next });
    expect(await readPaymentCookie(NUMBER)).toMatchObject({ number: NUMBER, reported });
  });

  it("keeps the order when its payment cannot be read, and never places it again", async () => {
    await cardCart();
    answers.OrderPayment = () => {
      throw new TypeError("socket hang up");
    };
    await expect(place(CARD)).resolves.toEqual({ ok: true, next: FINISH });
    await expect(place(CARD)).resolves.toEqual({ ok: true, next: FINISH });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
  });

  it("leads a second press and a second tab to the same unpaid order", async () => {
    await cardCart();
    paymentIs("UNPAID");
    await place(CARD);
    // A second press, whose cart cookie the first has cleared; then over a new cart.
    await expect(place(CARD)).resolves.toEqual({ ok: true, next: FINISH });
    await writeCartCookie({ cartId: "next", owner: "guest", store: "default" });
    await expect(place(CARD)).resolves.toEqual({ ok: true, next: FINISH });
    await expect(status()).resolves.toEqual({ ok: true, next: FINISH });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
    expect(sent("SetCheckoutPaymentMethod")).toHaveLength(1);
    expect(await readCartCookie()).toMatchObject({ cartId: "next" });
  });

  it("finds a card order after a lost answer, and keeps its way to be paid", async () => {
    await cardCart();
    answers.PlaceCheckoutOrder = () => {
      throw new TypeError("socket hang up");
    };
    await expect(place(CARD)).resolves.toMatchObject({ reason: "pending", state: "unknown" });
    expect(await readPaymentCookie(NUMBER)).toBeNull();
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: NUMBER, token: "tok" } } },
    });
    paymentIs("UNPAID");
    await expect(status()).resolves.toEqual({ ok: true, next: FINISH });
    expect(await readPaymentCookie(NUMBER)).toMatchObject({ number: NUMBER, cartId: "mine" });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
  });

  it("calls a decline the card's, with no order made, and lets another card be tried", async () => {
    await cardCart();
    answers.PlaceCheckoutOrder = () => refusal("Your card was declined.");
    await expect(place(CARD)).resolves.toEqual({ ok: false, reason: "declined" });
    expect(await readPaymentCookie(NUMBER)).toBeNull();
    answers.PlaceCheckoutOrder = () => PLACED;
    paymentIs("PAID");
    await expect(place(CARD)).resolves.toEqual({ ok: true, next: CONFIRMED });
  });

  it.each([
    ["another refusal", CARD, refusal("Some products are out of stock.")],
    ["a refusal with a code of Magento's", CARD, refusal("The card is off.", "CART_NOT_ACTIVE")],
    ["another method's refusal", BANK, refusal("Your card was declined.")],
  ])("shows Magento's words for %s", async (_name, input, answer) => {
    await cardCart();
    answers.PlaceCheckoutOrder = () => answer;
    await expect(place(input)).resolves.toMatchObject({ ok: false, reason: "failed" });
  });

  it("does not call it a decline when Magento has the order, or does not say", async () => {
    await cardCart();
    answers.PlaceCheckoutOrder = () => refusal("Your card was declined.");
    answers.OrderByCartId = () => {
      throw new TypeError("socket hang up");
    };
    await expect(place(CARD)).resolves.toMatchObject({ reason: "pending", state: "unknown" });
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: NUMBER, token: "tok" } } },
    });
    paymentIs("UNPAID");
    await expect(status()).resolves.toEqual({ ok: true, next: FINISH });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
  });

  /** The companion's answer for the cart Magento made no order of. */
  const lostPaymentIs = (lost: string, told: boolean | null = null) => {
    answers.LostPayment = () => ({
      data: { orderPaymentByCartId: { status: lost, shop_told: told } },
    });
  };

  /** Magento refuses the order, and from then on the companion answers so. */
  const refusedAnd = (lost: string, told: boolean | null = null) => {
    answers.PlaceCheckoutOrder = () => {
      lostPaymentIs(lost, told);
      return refusal("Unable to place order.");
    };
  };

  it("keeps waiting while nobody can say whether the card was charged, however long", async () => {
    await cardCart();
    refusedAnd("UNKNOWN");
    const checking = { ok: false, reason: "pending", state: "checking" };
    await expect(place(CARD)).resolves.toEqual(checking);
    vi.setSystemTime(NOW + 2 * 60 * 60 * 1000);
    await expect(status()).resolves.toEqual(checking);
    answers.LostPayment = () => {
      throw new TypeError("socket hang up");
    };
    await expect(status()).resolves.toEqual(checking);
    await expect(place(CARD)).resolves.toEqual(checking);
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
    // Nothing was taken after all: said at once, and another card may be tried.
    lostPaymentIs("NOTHING_TAKEN");
    await expect(status()).resolves.toMatchObject({ reason: "failed" });
  });

  it("ends a lost answer's wait as soon as nothing can have been taken", async () => {
    await cardCart();
    answers.PlaceCheckoutOrder = () => {
      throw new TypeError("socket hang up");
    };
    await place(CARD);
    await expect(status()).resolves.toMatchObject({ reason: "pending", state: "unknown" });
    lostPaymentIs("NOTHING_TAKEN");
    await expect(status()).resolves.toMatchObject({ reason: "failed" });
  });

  it.each([
    ["another card", CARD],
    ["another method", BANK],
  ])(
    "sends no order with %s from a cart that is charged, once its record is gone",
    async (_n, by) => {
      await cardCart();
      const charged = answers.CheckoutCart!;
      answers.CheckoutCart = (v) => {
        const { data } = charged(v) as { data: { cart: object } };
        return {
          data: { cart: { ...data.cart, selected_payment_method: { code: CARD.payment.code } } },
        };
      };
      lostPaymentIs("UNKNOWN");
      await expect(place(by)).resolves.toMatchObject({ reason: "pending", state: "checking" });
      lostPaymentIs("TAKEN_WITHOUT_ORDER", true);
      await expect(status()).resolves.toMatchObject({ reason: "charged", told: true });
      redis.entries.clear();
      await expect(place(by)).resolves.toMatchObject({ reason: "charged", told: true });
      expect(sent("PlaceCheckoutOrder")).toEqual([]);
      expect(sent("SetCheckoutPaymentMethod")).toEqual([]);
    },
  );

  it("asks again a moment later when a refusal cannot be checked", async () => {
    await cardCart();
    const none = answers.LostPayment!;
    answers.PlaceCheckoutOrder = () => {
      answers.LostPayment = () => {
        throw new TypeError("socket hang up");
      };
      return refusal("Your card was declined.");
    };
    await expect(place(CARD)).resolves.toMatchObject({ reason: "pending", state: "checking" });
    answers.LostPayment = none;
    await expect(status()).resolves.toMatchObject({ reason: "failed" });
  });

  it("sends nothing when it cannot be asked whether the cart was charged before", async () => {
    await cardCart();
    answers.LostPayment = () => {
      throw new TypeError("socket hang up");
    };
    await expect(place(CARD)).resolves.toMatchObject({ reason: "unavailable" });
    expect(sent("PlaceCheckoutOrder")).toEqual([]);
    expect(recorded()).toBeNull();
  });

  it("never offers another try once the card was charged and no order was made (D-225)", async () => {
    await cardCart();
    refusedAnd("TAKEN_WITHOUT_ORDER", false);
    const charged = { ok: false, reason: "charged", held: false, told: false };
    await expect(place(CARD)).resolves.toEqual(charged);
    // A second press and a reload say the same, and send nothing.
    await expect(place(CARD)).resolves.toEqual(charged);
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
    const read = await readCheckout(await requestStore());
    expect(read).toMatchObject({ kind: "placement", state: { held: false, told: false } });
    expect(await readCartCookie()).toMatchObject({ cartId: "mine" });
    // The shop's e-mail goes out.
    lostPaymentIs("TAKEN_WITHOUT_ORDER", true);
    await expect(status()).resolves.toEqual({ ...charged, told: true });
    lostPaymentIs("UNKNOWN");
    await expect(status()).resolves.toEqual({ ...charged, told: true });
    // The shop gives the money back: the cart can be paid for again, by the shopper's own press.
    lostPaymentIs("NO_PAYMENT");
    await expect(status()).resolves.toMatchObject({ reason: "failed" });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
    answers.PlaceCheckoutOrder = () => PLACED;
    paymentIs("PAID");
    await expect(place(CARD)).resolves.toEqual({ ok: true, next: CONFIRMED });
  });

  it("asks where the money is while Stripe has not said, and tells a held amount", async () => {
    await cardCart();
    refusedAnd("UNKNOWN");
    const checking = { ok: false, reason: "pending", state: "checking" };
    await expect(place(CARD)).resolves.toEqual(checking);
    await expect(status()).resolves.toEqual(checking);
    lostPaymentIs("HELD_WITHOUT_ORDER", true);
    await expect(status()).resolves.toEqual({
      ok: false,
      reason: "charged",
      held: true,
      told: true,
    });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
  });

  it("finds a charge without an order after a lost answer, and an order made late", async () => {
    await cardCart();
    answers.PlaceCheckoutOrder = () => {
      throw new TypeError("socket hang up");
    };
    await expect(place(CARD)).resolves.toMatchObject({ reason: "pending", state: "unknown" });
    lostPaymentIs("TAKEN_WITHOUT_ORDER", false);
    await expect(status()).resolves.toMatchObject({ reason: "charged", told: false });
    // Not known just now: still never to be paid again.
    lostPaymentIs("UNKNOWN");
    await expect(status()).resolves.toMatchObject({ reason: "charged", told: false });
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: NUMBER, token: "tok" } } },
    });
    paymentIs("PAID");
    await expect(status()).resolves.toEqual({ ok: true, next: CONFIRMED });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
  });

  it("asks about no payment for another method's refusal", async () => {
    await cardCart();
    answers.PlaceCheckoutOrder = () => refusal("Out of stock.");
    await place(BANK);
    expect(sent("LostPayment")).toEqual([]);
  });

  it("charges no card a total the page did not show", async () => {
    for (const total of [124.99, null]) {
      await cardCart(total);
      await expect(place(CARD)).resolves.toEqual({
        ok: false,
        reason: "total",
        total: "$125.00",
      });
    }
    expect(sent("SetCheckoutPaymentMethod")).toEqual([]);
    expect(sent("PlaceCheckoutOrder")).toEqual([]);
    // Nothing is taken from another method here, so it is placed as it always was.
    await expect(place(BANK)).resolves.toMatchObject({ ok: true });
  });

  it("charges no card a total that setting the method has changed, and says so", async () => {
    await cardCart();
    for (const [total, words] of [
      [130, "$130.00"],
      [null, null],
    ] as const) {
      methodTotal = total;
      await expect(place(CARD)).resolves.toEqual({ ok: false, reason: "total", total: words });
    }
    expect(sent("PlaceCheckoutOrder")).toEqual([]);
    // The page shows the new total, and its seal holds it: the next press places the order.
    methodTotal = 130;
    tab = await sealCheckoutTab({
      cartId: "mine",
      store: "default",
      customerId: null,
      total: 130,
    });
    answers.CheckoutCart = () => ({
      data: {
        cart: {
          ...QUOTE,
          available_payment_methods: [{ code: "stripe_payments", title: "Card" }],
          prices: { ...QUOTE.prices, grand_total: { value: 130 } },
        },
      },
    });
    paymentIs("PAID");
    await expect(place(CARD)).resolves.toEqual({ ok: true, next: CONFIRMED });
    expect(sent("PlaceCheckoutOrder")).toHaveLength(1);
  });

  it("knows a card order found after a lost answer for one, also when its payment is not known", async () => {
    await cardCart();
    answers.PlaceCheckoutOrder = () => {
      throw new TypeError("socket hang up");
    };
    await place(CARD);
    answers.OrderByCartId = () => ({
      data: { orderByCartId: { status: "PLACED", order: { number: NUMBER, token: "tok" } } },
    });
    paymentIs("UNKNOWN");
    await expect(status()).resolves.toEqual({ ok: true, next: FINISH });
  });

  it("keeps a waiting payment's way back from a tab whose cart is another's now", async () => {
    await cardCart();
    paymentIs("UNPAID");
    await place(CARD);
    jar.delete(`sf_payment_${NUMBER}`);
    await writePaymentCookie({
      number: "000000099",
      cartId: "older",
      store: "default",
      customerId: null,
      reported: false,
    });
    await expect(place(CARD)).resolves.toEqual({ ok: true, next: FINISH });
    expect(await readPaymentCookie(NUMBER)).toMatchObject({ number: NUMBER, cartId: "mine" });
  });

  it("places no card order where Magento does not offer the method", async () => {
    await cardCart();
    answers.CheckoutCart = () => ({ data: { cart: QUOTE } });
    await expect(place(CARD)).resolves.toMatchObject({ reason: "invalid", field: "payment" });
    expect(sent("PlaceCheckoutOrder")).toEqual([]);
  });
});

describe("finishCardPayment", () => {
  const placed = {
    number: NUMBER,
    cartId: "mine",
    store: "default",
    customerId: null as number | null,
    reported: false,
  };
  const finish = (reported = false, number = NUMBER) => finishCardPayment({ number, reported });
  const GONE = { ok: false, reason: "gone" };

  it("gives the client secret of an unpaid order to the browser that placed it", async () => {
    await writePaymentCookie(placed);
    paymentIs("UNPAID");
    await expect(finish()).resolves.toEqual({
      ok: false,
      reason: "unpaid",
      clientSecret: SECRET,
    });
    expect(calls).toEqual([{ operation: "OrderPayment", variables: { cartId: "mine" } }]);
    expect(everything()).not.toContain("secret");
  });

  it("gives it for no other status, and asks nobody to pay again", async () => {
    await writePaymentCookie(placed);
    for (const [state, expected] of [
      ["PAID", { ok: true, next: CONFIRMED }],
      ["CANCELED", { ok: true, next: CONFIRMED }],
      ["NO_PAYMENT", { ok: true, next: CONFIRMED }],
      ["RECEIVED", { ok: false, reason: "received" }],
      ["UNKNOWN", { ok: false, reason: "unknown" }],
    ] as const) {
      paymentIs(state);
      const answered = await finish();
      expect(answered, state).toEqual(expected);
      expect(JSON.stringify(answered)).not.toContain(SECRET);
    }
  });

  it("answers every other number alike, and asks Magento nothing", async () => {
    paymentIs("UNPAID");
    await expect(finish()).resolves.toEqual(GONE);
    await writePaymentCookie(placed);
    await expect(finish(false, "000000100")).resolves.toEqual(GONE);
    await writePaymentCookie({ ...placed, store: "other" });
    await expect(finish()).resolves.toEqual(GONE);
    await writePaymentCookie({ ...placed, customerId: 42 });
    await expect(finish()).resolves.toEqual(GONE);
    await writeSession({ token: "o.t.h", expiresAt: NOW / 1000 + 86_400, customerId: 7 });
    await expect(finish()).resolves.toEqual(GONE);
    expect(calls).toEqual([]);
  });

  // The first of two orders waits for the bank while a second one is placed (#709).
  describe("two unfinished orders", () => {
    const OLDER = "000000100";
    const secretOf = (cartId: string) => `pi_${cartId}_secret_1`;
    const state = new Map<string, string>();
    beforeEach(async () => {
      state.clear();
      state.set("older-cart", "UNPAID").set("mine", "UNPAID");
      answers.OrderPayment = ({ cartId }) => ({
        data: {
          orderPaymentByCartId: {
            status: state.get(String(cartId)),
            order_number: cartId === "mine" ? NUMBER : OLDER,
            grand_total: null,
            billing_country: null,
            client_secret: state.get(String(cartId)) === "UNPAID" ? secretOf(String(cartId)) : null,
          },
        },
      });
    });

    it("are both finished, the older one first, each by its own payment", async () => {
      await writePaymentCookie({ ...placed, number: OLDER, cartId: "older-cart" });
      await writePaymentCookie(placed);
      await expect(finish(false, OLDER)).resolves.toMatchObject({
        reason: "unpaid",
        clientSecret: secretOf("older-cart"),
      });
      state.set("older-cart", "PAID");
      await expect(finish(true, OLDER)).resolves.toEqual({
        ok: true,
        next: `/checkout/confirmation/${OLDER}`,
      });
      // The second is as it was, and is asked for by its own cart.
      await expect(finish()).resolves.toMatchObject({
        reason: "unpaid",
        clientSecret: secretOf("mine"),
      });
      state.set("mine", "PAID");
      await expect(finish(true)).resolves.toEqual({ ok: true, next: CONFIRMED });
      // Asked for once more, neither is payable again.
      await expect(finish(false, OLDER)).resolves.toMatchObject({ ok: true });
      await expect(finish()).resolves.toMatchObject({ ok: true });
      expect(sent("PlaceCheckoutOrder")).toEqual([]);
    });

    it("of a customer are both closed after signing out, and to another account", async () => {
      const mine = { ...placed, customerId: 42 };
      await writePaymentCookie({ ...mine, number: OLDER, cartId: "older-cart" });
      await writePaymentCookie(mine);
      const as = (customerId: number) =>
        writeSession({ token: "o.t.h", expiresAt: NOW / 1000 + 86_400, customerId });
      await as(42);
      for (const number of [OLDER, NUMBER]) {
        await expect(finish(false, number)).resolves.toMatchObject({ reason: "unpaid" });
      }
      calls.length = 0;
      for (const next of [clearSession, () => as(7)]) {
        await next();
        for (const number of [OLDER, NUMBER]) {
          await expect(finish(false, number)).resolves.toEqual(GONE);
        }
      }
      expect(calls).toEqual([]);
    });
  });

  it("keeps a finished order finished when Magento does not answer once", async () => {
    await writePaymentCookie(placed);
    paymentIs("CANCELED");
    await finish();
    paymentIs("UNKNOWN");
    await finish(true);
    expect(await readPaymentCookie(NUMBER)).toMatchObject({ reported: true, finished: true });
    expect(jar.get(`sf_payment_${NUMBER}`)?.options?.maxAge).toBe(1800);
  });

  it("keeps a paid or canceled order's cookie half an hour, for Back and a second tab", async () => {
    const cookie = () => jar.get(`sf_payment_${NUMBER}`)?.options?.maxAge;
    for (const state of ["PAID", "CANCELED"] as const) {
      jar.clear();
      vi.setSystemTime(NOW);
      await writePaymentCookie(placed);
      expect(cookie()).toBe(86_400);
      paymentIs(state);
      await expect(finish()).resolves.toEqual({ ok: true, next: CONFIRMED });
      expect(cookie()).toBe(1800);
      // Asked for again, the same answer, and its time is not renewed.
      vi.setSystemTime(NOW + 29 * 60_000);
      const written = jar.get(`sf_payment_${NUMBER}`)?.value;
      await expect(finish()).resolves.toEqual({ ok: true, next: CONFIRMED });
      expect(jar.get(`sf_payment_${NUMBER}`)?.value).toBe(written);
      vi.setSystemTime(NOW + 31 * 60_000);
      await expect(finish()).resolves.toEqual(GONE);
    }
  });

  it("refuses input outside the strict schema", async () => {
    await writePaymentCookie(placed);
    for (const input of [
      null,
      { number: NUMBER },
      { number: NUMBER, reported: "yes" },
      { number: "../1", reported: false },
      { number: NUMBER, reported: false, cartId: "someone-else" },
    ]) {
      await expect(finishCardPayment(input)).resolves.toEqual(GONE);
    }
    expect(calls).toEqual([]);
  });

  it("takes Stripe's report as a choice of words, never as payment", async () => {
    await writePaymentCookie(placed);
    paymentIs("UNPAID");
    await expect(finish(true)).resolves.toMatchObject({ reason: "unpaid" });
    expect(await readPaymentCookie(NUMBER)).toMatchObject({ reported: true });
    // Once reported, no answer is "being confirmed", also after a reload.
    paymentIs("UNKNOWN");
    await expect(finish(false)).resolves.toEqual({ ok: false, reason: "received" });
  });

  it("does not take another order's payment for this one's", async () => {
    await writePaymentCookie(placed);
    paymentIs("UNPAID", "000000999");
    await expect(finish()).resolves.toEqual({ ok: false, reason: "unknown" });
  });

  it("neither asks to pay nor fails once Magento no longer answers by the cart", async () => {
    await writePaymentCookie(placed);
    answers.OrderPayment = () => ({
      errors: [
        { message: "Could not find a cart", extensions: { category: "graphql-no-such-entity" } },
      ],
      data: null,
    });
    await expect(finish()).resolves.toEqual({ ok: true, next: CONFIRMED });
  });

  it("answers unknown, with nothing of the secret logged, when Magento cannot be asked", async () => {
    await writePaymentCookie(placed);
    answers.OrderPayment = () => {
      throw new TypeError("socket hang up");
    };
    await expect(finish()).resolves.toEqual({ ok: false, reason: "unknown" });
    paymentIs("UNPAID");
    await finish();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret");
  });
});
