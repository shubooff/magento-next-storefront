import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearCartCookie,
  clearEditorSession,
  clearSession,
  readCartCookie,
  readEditorSession,
  readGuestOrder,
  readSession,
  writeCartCookie,
  writeEditorSession,
  writeGuestOrder,
  writeSession,
  readEarlierOrder,
  readPaymentCookie,
  writePaymentCookie,
} from "@/lib/session/cookies";
import { seal } from "@/lib/session/seal";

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
  }),
}));

const SECRET = "s".repeat(40);
const PREVIOUS = "p".repeat(40);
const NOW = Date.UTC(2026, 10, 21, 12);
const nowSeconds = NOW / 1000;

const session = { token: "header.payload.signature", expiresAt: nowSeconds + 3600, customerId: 42 };
const payment = {
  number: "000000123",
  cartId: "masked-cart-id",
  store: "base",
  customerId: null,
  reported: false,
} as const;
const cart = { cartId: "masked-cart-id", owner: "guest", store: "base" } as const;

beforeEach(() => {
  jar.clear();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("VERCEL_TARGET_ENV", undefined);
  vi.stubEnv("CI", undefined);
  vi.stubEnv("STOREFRONT_ORIGIN", "http://shop.test:3000");
  vi.stubEnv("SESSION_SEAL_SECRET", SECRET);
  vi.stubEnv("SESSION_SEAL_SECRET_PREVIOUS", undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("writers", () => {
  it("write a sealed, httpOnly, SameSite=Lax cookie that lives as long as the token", async () => {
    await writeSession(session);
    const entry = jar.get("sf_session");
    expect(entry?.value).toMatch(/^v1\./);
    expect(entry?.value).not.toContain(session.token);
    expect(entry?.options).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: 3600,
    });
  });

  it("set Secure when the storefront origin is https", async () => {
    vi.stubEnv("STOREFRONT_ORIGIN", "https://shop.example.com");
    await writeCartCookie(cart);
    expect(jar.get("sf_cart")?.options).toMatchObject({ secure: true, maxAge: 30 * 86_400 });
  });

  it("scope the editor cookie to /editor for as long as Magento's session, at most 8 hours", async () => {
    const editor = { token: "editor-token", store: "default", permissions: ["cms-page:edit"] };
    await writeEditorSession({ ...editor, expiresAt: nowSeconds + 8 * 3600 });
    expect(jar.get("sf_editor")?.options).toMatchObject({ path: "/editor", maxAge: 8 * 3600 });
    await writeEditorSession({ ...editor, expiresAt: nowSeconds + 600 });
    expect(jar.get("sf_editor")?.options).toMatchObject({ maxAge: 600 });
    await writeEditorSession({ ...editor, expiresAt: nowSeconds + 30 * 86_400 });
    expect(jar.get("sf_editor")?.options).toMatchObject({ maxAge: 8 * 3600 });
  });

  it("give the guest order cookie 30 minutes", async () => {
    await writeGuestOrder({ number: "000000123", token: "guest-token" });
    expect(jar.get("sf_guest_order")?.options).toMatchObject({ maxAge: 1800 });
  });

  it("give each card order's cookie a day, on the checkout's paths alone", async () => {
    await writePaymentCookie(payment);
    expect(jar.get(`sf_payment_${payment.number}`)?.options).toMatchObject({
      path: "/checkout",
      maxAge: 86_400,
      httpOnly: true,
    });
  });

  it("never seal a client secret into the payment cookie", async () => {
    await writePaymentCookie({ ...payment, clientSecret: "secret" } as never);
    await expect(readPaymentCookie(payment.number)).resolves.toEqual(payment);
  });

  it("keep two unfinished card orders apart (#709)", async () => {
    const second = { ...payment, number: "000000124", cartId: "second" };
    await writePaymentCookie(payment);
    await writePaymentCookie(second);
    await expect(readPaymentCookie(payment.number)).resolves.toEqual(payment);
    await expect(readPaymentCookie(second.number)).resolves.toEqual(second);
    await expect(readPaymentCookie("000000125")).resolves.toBeNull();
    // One order's cookie under another's name opens nothing.
    jar.set("sf_payment_000000125", jar.get("sf_payment_000000124")!);
    await expect(readPaymentCookie("000000125")).resolves.toBeNull();
    for (const { value } of jar.values()) expect(value.length).toBeLessThan(600);
  });

  it("keep eight card orders, the oldest going first", async () => {
    const number = (index: number) => `00000020${index}`;
    for (let index = 1; index <= 9; index += 1) {
      await writePaymentCookie({ ...payment, number: number(index) });
    }
    await expect(readPaymentCookie(number(1))).resolves.toBeNull();
    expect(jar.get(`sf_payment_${number(1)}`)).toMatchObject({
      value: "",
      options: { path: "/checkout", maxAge: 0 },
    });
    for (let index = 2; index <= 9; index += 1) {
      await expect(readPaymentCookie(number(index))).resolves.toMatchObject({
        number: number(index),
      });
    }
    // Written again, an order pushes none out.
    await writePaymentCookie({ ...payment, number: number(9), reported: true });
    await expect(readPaymentCookie(number(2))).resolves.not.toBeNull();
  });

  it("let a finished order go before an unfinished one, whatever its age", async () => {
    const number = (index: number) => `00000020${index}`;
    for (let index = 1; index <= 8; index += 1) {
      await writePaymentCookie({ ...payment, number: number(index), finished: index === 6 });
    }
    expect(jar.get(`sf_payment_${number(6)}`)?.options).toMatchObject({ maxAge: 1800 });
    await writePaymentCookie({ ...payment, number: number(9) });
    await expect(readPaymentCookie(number(6))).resolves.toBeNull();
    for (const index of [1, 2, 3, 4, 5, 7, 8, 9]) {
      await expect(readPaymentCookie(number(index))).resolves.not.toBeNull();
    }
  });

  it("make a cookie's name only of a number Magento can issue", async () => {
    for (const number of ["", "a b", "1;x", "1=2", "../1", "1\n2", "x".repeat(33)]) {
      await expect(writePaymentCookie({ ...payment, number })).rejects.toThrow(TypeError);
      await expect(readPaymentCookie(number)).resolves.toBeNull();
    }
    expect(jar.size).toBe(0);
  });

  it("read the one cookie of before D-234 for its own order", async () => {
    const value = await seal("sf_payment", payment, { secret: SECRET, expiresAt: nowSeconds + 60 });
    jar.set("sf_payment", { value });
    await expect(readPaymentCookie(payment.number)).resolves.toEqual(payment);
    await expect(readPaymentCookie("000000124")).resolves.toBeNull();
    // Noted anew under its own name, that one counts.
    await writePaymentCookie({ ...payment, reported: true });
    await expect(readPaymentCookie(payment.number)).resolves.toMatchObject({ reported: true });
    // The old one goes with it, and not with another order's.
    expect(jar.get("sf_payment")?.value).toBe("");
    jar.set("sf_payment", { value });
    await writePaymentCookie({ ...payment, number: "000000124" });
    expect(jar.get("sf_payment")?.value).toBe(value);
  });

  it("refuse a session whose token has already expired", async () => {
    await expect(writeSession({ ...session, expiresAt: nowSeconds })).rejects.toThrow(RangeError);
    expect(jar.has("sf_session")).toBe(false);
  });

  it("seal only the cookie's own fields", async () => {
    await writeSession({ ...session, email: "someone@example.com" } as never);
    await expect(readSession()).resolves.toEqual(session);
    const wider = await seal(
      "sf_session",
      { ...session, email: "x" },
      {
        secret: SECRET,
        expiresAt: session.expiresAt,
      },
    );
    expect(jar.get("sf_session")!.value.length).toBeLessThan(wider.length);
  });

  it("refuse contents of the wrong shape", async () => {
    await expect(writeCartCookie({ ...cart, owner: "admin" } as never)).rejects.toThrow(TypeError);
    expect(jar.has("sf_cart")).toBe(false);
  });

  it("clear a cookie with its own path and Max-Age=0", async () => {
    await clearSession();
    await clearCartCookie();
    await clearEditorSession();
    expect(jar.get("sf_session")).toMatchObject({ value: "", options: { path: "/", maxAge: 0 } });
    expect(jar.get("sf_cart")).toMatchObject({ value: "", options: { maxAge: 0 } });
    expect(jar.get("sf_editor")).toMatchObject({ options: { path: "/editor", maxAge: 0 } });
  });
});

describe("readers", () => {
  it("return what the writer wrote", async () => {
    await writeSession(session);
    await writeCartCookie(cart);
    await writeGuestOrder({ number: "000000123", token: "guest-token" });
    await writeEditorSession({
      token: "t",
      expiresAt: nowSeconds + 3600,
      store: "default",
      permissions: [],
    });
    await expect(readSession()).resolves.toEqual(session);
    await expect(readCartCookie()).resolves.toEqual({ ...cart, writtenAt: nowSeconds });
    await expect(readGuestOrder()).resolves.toEqual({ number: "000000123", token: "guest-token" });
    await expect(readEditorSession()).resolves.toEqual({
      token: "t",
      expiresAt: nowSeconds + 3600,
      store: "default",
      permissions: [],
    });
  });

  it("return null without a cookie, or for an empty one", async () => {
    await expect(readSession()).resolves.toBeNull();
    await clearSession();
    await expect(readSession()).resolves.toBeNull();
  });

  it("return null for a tampered cookie", async () => {
    await writeSession(session);
    const value = jar.get("sf_session")!.value;
    jar.set("sf_session", { value: `${value.slice(0, -3)}AAA` });
    await expect(readSession()).resolves.toBeNull();
  });

  it("return null for one cookie's value copied into another", async () => {
    await writeCartCookie(cart);
    jar.set("sf_session", { value: jar.get("sf_cart")!.value });
    await expect(readSession()).resolves.toBeNull();
  });

  it("return null once the cookie's expiry has passed, whatever the browser kept", async () => {
    await writeSession(session);
    vi.setSystemTime(NOW + 3600 * 1000);
    await expect(readSession()).resolves.toBeNull();
  });

  it("read a cookie sealed with the previous secret while it is configured", async () => {
    const value = await seal("sf_session", session, {
      secret: PREVIOUS,
      expiresAt: session.expiresAt,
    });
    jar.set("sf_session", { value });
    await expect(readSession()).resolves.toBeNull();
    vi.stubEnv("SESSION_SEAL_SECRET_PREVIOUS", PREVIOUS);
    await expect(readSession()).resolves.toEqual(session);
  });

  it("return null for sealed contents of the wrong shape", async () => {
    const value = await seal(
      "sf_cart",
      { cartId: "x" },
      { secret: SECRET, expiresAt: nowSeconds + 60 },
    );
    jar.set("sf_cart", { value });
    await expect(readCartCookie()).resolves.toBeNull();
  });
});

describe("payload schemas", () => {
  const sealed = (name: string, data: unknown) =>
    seal(name, data, { secret: SECRET, expiresAt: nowSeconds + 60 });
  const read = {
    sf_session: readSession,
    sf_cart: readCartCookie,
    sf_guest_order: readGuestOrder,
    sf_payment_000000123: () => readPaymentCookie("000000123"),
    sf_earlier_order: readEarlierOrder,
    sf_editor: readEditorSession,
  } as const;
  const valid = {
    sf_session: session,
    sf_cart: { ...cart, writtenAt: nowSeconds },
    sf_guest_order: { number: "000000123", token: "guest-token" },
    sf_payment_000000123: payment,
    sf_earlier_order: { cartId: "masked", store: "default", customerId: 42 },
    sf_editor: {
      token: "e".repeat(64),
      expiresAt: nowSeconds + 60,
      store: "default",
      permissions: ["cms-page:edit"],
    },
  } as const;

  it("drop an unknown key, so a newer deployment's cookie still reads", async () => {
    for (const name of Object.keys(read) as (keyof typeof read)[]) {
      jar.set(name, { value: await sealed(name, { ...valid[name], addedLater: "x" }) });
      await expect(read[name](), name).resolves.toEqual(valid[name]);
    }
  });

  it("read a cart cookie written before P5-1: website, no writtenAt", async () => {
    jar.set("sf_cart", {
      value: await sealed("sf_cart", { cartId: "c", owner: "guest", website: "base" }),
    });
    await expect(readCartCookie()).resolves.toEqual({
      cartId: "c",
      owner: "guest",
      store: "base",
      writtenAt: 0,
    });
  });

  it("keep a guest order token for a 254-character e-mail address", async () => {
    // Magento's token for `number|email|postcode` with such an address is about 420 characters.
    const order = { number: "000000123", token: `0:3:${"A".repeat(420)}` };
    await writeGuestOrder(order);
    await expect(readGuestOrder()).resolves.toEqual(order);
  });

  it("read website only when store is missing, as before", async () => {
    const cases: [Record<string, unknown>, string | null][] = [
      [{ ...cart, website: "" }, "base"],
      [{ ...cart, website: 7 }, "base"],
      [{ ...cart, store: null, website: "legacy" }, "legacy"],
      [{ ...cart, store: "", website: "legacy" }, null],
    ];
    for (const [data, store] of cases) {
      jar.set("sf_cart", { value: await sealed("sf_cart", data) });
      const read = await readCartCookie();
      expect(read?.store ?? null, JSON.stringify(data)).toBe(store);
    }
  });

  it("refuse a wrong type or an oversize value", async () => {
    const bad: [keyof typeof read, Record<string, unknown>][] = [
      ["sf_session", { ...session, token: 42 }],
      ["sf_session", { ...session, token: "" }],
      ["sf_session", { ...session, token: "t".repeat(2049) }],
      ["sf_session", { ...session, expiresAt: 1.5 }],
      ["sf_session", { ...session, expiresAt: 2 ** 60 }],
      ["sf_session", { ...session, customerId: 0 }],
      ["sf_cart", { ...cart, owner: "admin" }],
      ["sf_cart", { ...cart, store: "" }],
      ["sf_cart", { cartId: "c", owner: "guest" }],
      ["sf_cart", { ...cart, writtenAt: -1 }],
      ["sf_cart", { ...cart, cartId: "c".repeat(256) }],
      ["sf_guest_order", { number: 123, token: "t" }],
      ["sf_guest_order", { number: "1".repeat(65), token: "t" }],
      ["sf_guest_order", { number: "1", token: "t".repeat(1025) }],
      ["sf_payment_000000123", { ...payment, number: "" }],
      ["sf_payment_000000123", { ...payment, customerId: 0 }],
      ["sf_payment_000000123", { ...payment, reported: "yes" }],
      ["sf_earlier_order", { ...valid.sf_earlier_order, customerId: null }],
      ["sf_earlier_order", { ...valid.sf_earlier_order, cartId: "" }],
      ["sf_editor", { ...valid.sf_editor, permissions: "cms-page:edit" }],
      ["sf_editor", { ...valid.sf_editor, permissions: [""] }],
      ["sf_editor", { ...valid.sf_editor, permissions: Array(65).fill("cms-page:edit") }],
      ["sf_editor", { ...valid.sf_editor, store: "s".repeat(65) }],
    ];
    for (const [name, data] of bad) {
      jar.set(name, { value: await sealed(name, data) });
      await expect(read[name](), JSON.stringify(data).slice(0, 80)).resolves.toBeNull();
    }
    for (const data of [null, [], "text", 1]) {
      jar.set("sf_session", { value: await sealed("sf_session", data) });
      await expect(readSession()).resolves.toBeNull();
    }
  });
});
