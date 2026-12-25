import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { onRequestError, register } from "@/instrumentation";
import { TypedDocumentString } from "@/lib/graphql/graphql";
import { magento } from "@/lib/magento/magento";
import { parseDsn, startAlerts } from "@/lib/platform/alerts";
import { logEvent, onEvent } from "@/lib/platform/log";
import { storeFromCode } from "@/lib/store/request";

// The alerts (spec 10, section 5; P7-5, D-228): which events leave for Sentry, what they hold, how
// many are sent, and that the shop does not notice when Sentry does not answer.

/** No real key; put together here, as the token below, so the secret scan sees none. */
const KEY = "0123abcd".repeat(4);
const DSN = `https://${KEY}@o1.ingest.de.sentry.io/42`;
const EMAIL = "anna.berg@example.com";
const CART = "Qw3rTy7uIoPasDfGhJkLzXcVbNm12345";
/** Shaped like Magento's customer token; put together here, so the secret scan sees none. */
const TOKEN = ["eyJraWQiOiIxIn0", "eyJ1aWQiOjQyfQ", "c2lnbmF0dXJl"].join(".");
const PERSONAL = [EMAIL, encodeURIComponent(EMAIL), CART, TOKEN, "Anna Berg", "24 Harbour Street"];
const WORDS = PERSONAL.join(" ");

const waiting = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("@vercel/functions", () => ({
  waitUntil: (promise: Promise<unknown>) => waiting.push(promise),
}));

type Sent = { url: string; headers: Record<string, string>; body: string };
let sent: Sent[];
let answer: (signal: AbortSignal) => Response | Promise<Response>;
/** What Magento answers. */
let magentoAnswer: () => Response;

const event = ({ body }: Sent) => JSON.parse(body.split("\n")[2]!) as Record<string, unknown>;
const titles = () => sent.map((each) => event(each).message);
async function delivered() {
  await Promise.all(waiting.splice(0));
}

beforeEach(() => {
  sent = [];
  waiting.length = 0;
  answer = () => new Response("{}");
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T10:00:00Z") });
  vi.stubEnv("SENTRY_DSN", DSN);
  vi.stubEnv("VERCEL_TARGET_ENV", undefined);
  vi.stubEnv("CI", undefined);
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  vi.stubGlobal("fetch", async (url: string | URL | Request, init: RequestInit = {}) => {
    const address = url instanceof Request ? url.url : String(url);
    if (!address.includes("sentry.io")) return magentoAnswer();
    sent.push({
      url: address,
      headers: init.headers as Record<string, string>,
      body: String(init.body),
    });
    return answer(init.signal!);
  });
  startAlerts();
});

afterEach(() => {
  onEvent(undefined);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SIGNATURE = { reason: "signature invalid" };

describe("what is sent", () => {
  it("is one Sentry event, with these fields and no others", async () => {
    logEvent("warn", "webhook.refused", SIGNATURE);
    await delivered();
    expect(sent).toHaveLength(1);
    const [{ url, headers, body }] = sent as [Sent];
    expect(url).toBe("https://o1.ingest.de.sentry.io/api/42/envelope/");
    expect(headers).toEqual({
      "content-type": "application/x-sentry-envelope",
      "x-sentry-auth": `Sentry sentry_version=7, sentry_client=shubo-storefront/1.0, sentry_key=${KEY}`,
    });
    const [envelope, item, payload] = body.split("\n").map((line) => line && JSON.parse(line));
    const id = expect.stringMatching(/^[0-9a-f]{32}$/);
    expect(envelope).toEqual({ event_id: id, sent_at: "2026-12-24T10:00:00.000Z" });
    expect(item).toEqual({ type: "event" });
    expect(payload).toEqual({
      event_id: envelope.event_id,
      timestamp: Date.now() / 1000,
      platform: "node",
      level: "error",
      logger: "webhook.refused",
      environment: "local",
      message: "A cache update from Magento was refused: signature invalid",
      fingerprint: ["local", "webhook.refused", "signature invalid", "2026-12-24"],
      tags: { reason: "signature invalid" },
      extra: { more_since_the_last_alert: 0 },
    });
  });

  it("holds nothing personal, whatever field of an event holds it", async () => {
    const FIELDS = (
      "type operation status method reason endpoint state source digest delivery mode tags error " +
      "words variables cart path store email address token cookie body"
    ).split(" ");
    const events = [
      "magento.error",
      "webhook.refused",
      "revalidation.rejected",
      "order.placement",
      "request.failed",
    ];
    for (const name of events) {
      for (const value of [...PERSONAL, WORDS]) {
        vi.advanceTimersByTime(60 * 60_000 + 1);
        logEvent("error", name, Object.fromEntries(FIELDS.map((field) => [field, value])));
        await delivered();
      }
    }
    expect(new Set(sent.map((each) => event(each).logger))).toEqual(new Set(events));
    // A cart ID alone looks like a name in our code; `redact` has replaced it before.
    for (const secret of [...PERSONAL, "Berg", "Harbour"]) {
      expect(sent.map(({ body }) => body).join("\n")).not.toContain(secret);
    }
  });

  it("of a failed call to Magento, holds neither its variables nor Magento's words", async () => {
    vi.stubEnv("MAGENTO_GRAPHQL_URL", "http://api.shop.test:8180/graphql");
    vi.stubEnv("STORE_CURRENCY", "USD");
    vi.stubEnv("ORIGIN_SECRET", "a".repeat(64));
    magentoAnswer = () =>
      Response.json({ errors: [{ message: WORDS, extensions: { category: "internal" } }] });
    const document = new TypedDocumentString<object, Record<string, unknown>>(
      "mutation SetGuestEmail($email: String!, $cartId: String!) { ok }",
    );
    const store = storeFromCode("default")!;
    const call = () =>
      magento(document, { email: EMAIL, cartId: CART }, { store, method: "POST", token: TOKEN });
    await expect(call()).rejects.toMatchObject({ name: "MagentoGraphQLError" });
    await delivered();
    expect(sent.map(event)).toMatchObject([
      {
        message: "Magento failed (SetGuestEmail)",
        fingerprint: ["local", "magento.error", "MagentoGraphQLError", "2026-12-24"],
        tags: {
          type: "MagentoGraphQLError",
          operation: "SetGuestEmail",
          status: "200",
          method: "POST",
        },
      },
    ]);
    for (const secret of PERSONAL) expect(sent[0]!.body).not.toContain(secret);

    magentoAnswer = () => new Response("down", { status: 503 });
    await expect(call()).rejects.toThrow();
    await delivered();
    expect(titles()[1]).toBe("Magento does not answer");
  });

  it("of an error nobody caught, holds its class and digest, and nothing of the request", async () => {
    const error = Object.assign(new TypeError(WORDS), { digest: "123456789" });
    const request = { path: `/x?email=${EMAIL}`, method: "GET", headers: { cookie: TOKEN } };
    const context = { routeType: "render", routePath: "/[store]/cart" } as Parameters<
      typeof onRequestError
    >[2];
    await onRequestError(error, request, context);
    // Magento's own are sent as `magento.error`.
    await onRequestError(
      Object.assign(new Error(WORDS), { name: "MagentoServerError" }),
      request,
      context,
    );
    await delivered();
    expect(sent.map(event)).toMatchObject([
      {
        message: "The shop failed: TypeError (render)",
        tags: { type: "TypeError", source: "render", digest: "123456789" },
      },
    ]);
    for (const secret of [...PERSONAL, "[store]"]) expect(sent[0]!.body).not.toContain(secret);
  });
});

describe("which events are sent", () => {
  it("names a charge without an order, an unknown placement and refused orders", async () => {
    for (const state of ["charged", "unknown", "failed", "unrecorded", "unavailable"]) {
      logEvent("error", "order.placement", { state, cart: "0123456789abcdef" });
    }
    await delivered();
    expect(titles()).toEqual([
      "A card was charged and Magento saved no order",
      "Magento did not say whether an order was placed",
      "An order whose outcome was unknown was not placed",
      "An order's outcome could not be recorded: Redis did not answer",
      "Orders are refused: Redis does not answer",
    ]);
  });

  it("leaves out ordinary answers and events that need nobody", async () => {
    logEvent("warn", "magento.error", { type: "MagentoGraphQLError", operation: "AddToCart" });
    logEvent("warn", "order.placement", { state: "failed" });
    logEvent("warn", "revalidation.rejected", { reason: "budget exhausted" });
    logEvent("info", "webhook.delivery", { mode: "tags", tags: 2 });
    logEvent("error", "magento.circuit", { state: "open" });
    logEvent("error", "constructor", {});
    await delivered();
    expect(sent).toEqual([]);
  });
});

describe("how many are sent", () => {
  const down = (operation: string) =>
    logEvent("error", "magento.error", { type: "MagentoUnavailable", operation, status: 503 });

  const fault = (operation: string) =>
    logEvent("error", "magento.error", { type: "MagentoGraphQLError", operation, status: 200 });

  it("sends the same alert once an hour, and says how often it happened meanwhile", async () => {
    for (let i = 0; i < 500; i++) down("Cart");
    await delivered();
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(60 * 60_000);
    down("Cart");
    await delivered();
    expect(sent).toHaveLength(2);
    expect(event(sent[1]!).extra).toEqual({ more_since_the_last_alert: 499 });
  });

  it("makes a new group each day, so the same problem writes again on another day", async () => {
    const groups = () => sent.map((each) => (event(each).fingerprint as string[]).join(" "));
    vi.setSystemTime(new Date("2026-12-24T22:30:00Z"));
    down("Cart");
    await delivered();
    vi.setSystemTime(new Date("2026-12-24T23:59:00Z"));
    down("Cart");
    await delivered();
    // Just after midnight: held back, the last one left two minutes ago.
    vi.setSystemTime(new Date("2026-12-25T00:01:00Z"));
    down("Cart");
    await delivered();
    vi.setSystemTime(new Date("2027-01-15T10:00:00Z"));
    down("Cart");
    await delivered();
    expect(groups()).toEqual([
      "local magento.error MagentoUnavailable 2026-12-24",
      "local magento.error MagentoUnavailable 2026-12-24",
      "local magento.error MagentoUnavailable 2027-01-15",
    ]);
  });

  it("sends one alert for an outage, whatever was asked of Magento", async () => {
    for (let i = 0; i < 50; i++) down(`Operation${i}`);
    await delivered();
    expect(titles()).toEqual(["Magento does not answer"]);
  });

  it("puts Magento's faults in one group, at most 10 an hour, and still sends the others", async () => {
    for (let i = 0; i < 50; i++) fault(`Operation${i}`);
    await delivered();
    expect(sent).toHaveLength(10);
    expect(new Set(sent.map((each) => JSON.stringify(event(each).fingerprint))).size).toBe(1);
    // Neither another event nor an outage after the faults is kept back by them.
    logEvent("error", "order.placement", { state: "charged" });
    down("Cart");
    await delivered();
    expect(titles().slice(10)).toEqual([
      "A card was charged and Magento saved no order",
      "Magento does not answer",
    ]);
    vi.advanceTimersByTime(60 * 60_000);
    fault("Cart");
    await delivered();
    expect(sent).toHaveLength(13);
  });

  it.each([
    ["Retry-After", new Headers({ "retry-after": "600" }), 429, 600],
    ["no header", new Headers(), 429, 60],
    ["a limit on errors", new Headers({ "x-sentry-rate-limits": "600:error:key" }), 200, 600],
    ["a limit on all", new Headers({ "x-sentry-rate-limits": "5:span:org, 600::org" }), 200, 600],
  ])("stops for as long as Sentry asks (%s)", async (_name, headers, status, seconds) => {
    answer = () => new Response(null, { headers, status });
    fault("First");
    await delivered();
    vi.advanceTimersByTime(seconds * 1000 - 1);
    fault("Second");
    await delivered();
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(1);
    fault("Second");
    await delivered();
    expect(sent).toHaveLength(2);
    expect(event(sent[1]!).extra).toEqual({ more_since_the_last_alert: 1 });
  });

  it("does not stop for a limit on something else", async () => {
    answer = () =>
      new Response(null, { headers: { "x-sentry-rate-limits": "600:transaction:key" } });
    fault("First");
    await delivered();
    fault("Second");
    await delivered();
    expect(sent).toHaveLength(2);
  });
});

describe("a server that cannot start", () => {
  it.each([
    [{ REDIS_URL: undefined }, "local"],
    [{ VERCEL_TARGET_ENV: "qa" }, "unknown"],
  ])("is an alert, and still fails (%j)", async (wrong, environment) => {
    for (const [name, value] of Object.entries(wrong)) vi.stubEnv(name, value);
    expect(() => register()).toThrow();
    await delivered();
    expect(sent.map(event)).toMatchObject([
      { message: "The shop cannot start: a setting is missing or wrong", environment },
    ]);
  });
});

describe("without Sentry", () => {
  it("an outage of Sentry does not use up the hour's alerts", async () => {
    answer = () => new Response(null, { status: 500 });
    for (let i = 0; i < 15; i++) {
      logEvent("warn", "webhook.refused", SIGNATURE);
      await delivered();
      vi.advanceTimersByTime(60_000);
    }
    answer = () => new Response("{}");
    logEvent("warn", "webhook.refused", SIGNATURE);
    await delivered();
    expect(sent).toHaveLength(16);
    expect(event(sent[15]!).extra).toEqual({ more_since_the_last_alert: 15 });
  });

  it.each([
    ["fails", () => Promise.reject(new TypeError("fetch failed")), "TypeError"],
    ["refuses", () => new Response(null, { status: 403 }), 403],
  ])("the shop goes on when it %s, and tries again after a minute", async (_name, how, failure) => {
    answer = how;
    logEvent("warn", "webhook.refused", SIGNATURE);
    await delivered();
    expect(vi.mocked(console.warn).mock.calls.map(([line]) => JSON.parse(line))).toContainEqual({
      event: "alert.failed",
      alert: "webhook.refused",
      failure,
    });
    logEvent("warn", "webhook.refused", SIGNATURE);
    await delivered();
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(60_000);
    logEvent("warn", "webhook.refused", SIGNATURE);
    await delivered();
    expect(sent).toHaveLength(2);
  });

  it("never waits for an answer, and gives up on one after 3 seconds", () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    answer = () => new Promise<Response>(() => {});
    // Returns nothing to wait for; the function's life is prolonged through `waitUntil` alone.
    expect(logEvent("warn", "webhook.refused", SIGNATURE)).toBeUndefined();
    expect(waiting).toHaveLength(1);
    expect(timeout).toHaveBeenCalledWith(3_000);
  });

  it.each([undefined, "", "https://sentry.io/42", "http://abc@sentry.io/42", "a secret"])(
    "sends nothing with SENTRY_DSN %j, and never prints it",
    async (dsn) => {
      vi.mocked(console.warn).mockClear();
      vi.stubEnv("SENTRY_DSN", dsn);
      startAlerts();
      logEvent("warn", "webhook.refused", SIGNATURE);
      await delivered();
      expect(sent).toEqual([]);
      if (dsn) expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(dsn);
    },
  );

  it("reads the address of a project", () => {
    expect(parseDsn(DSN)).toEqual({
      url: "https://o1.ingest.de.sentry.io/api/42/envelope/",
      key: KEY,
    });
  });
});
