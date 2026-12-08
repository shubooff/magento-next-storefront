import { beforeEach, describe, expect, it, vi } from "vitest";

// The contact form's Server Action (P5-9, spec 05 section 7) against a stubbed Magento (fetch): the
// strict schema with the form's checks bypassed, the bot check, and Magento's answers.

const checkBotId = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => new Headers({ host: "shop.test:3000", "user-agent": "UA" }),
}));
vi.mock("botid/server", () => ({ checkBotId }));

const { sendContactMessage } = await import("@/lib/contact/action");

type Call = { operation: string; variables: Record<string, unknown> };
const calls: Call[] = [];
let answer: () => Response | object;

const VALID = {
  name: "Anna Berg",
  email: "anna.berg@example.com",
  telephone: "+1 (555) 010-0",
  message: "Does the linen shirt come in XL?",
};

beforeEach(() => {
  calls.length = 0;
  checkBotId.mockReset();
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
  answer = () => ({ data: { contactUs: { status: true } } });
  vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as {
      operationName: string;
      variables: Record<string, unknown>;
    };
    calls.push({ operation: body.operationName, variables: body.variables });
    const result = answer();
    return result instanceof Response ? result : Response.json(result);
  });
});

/** A production deployment on Vercel, where the bot check runs. */
function onVercel() {
  vi.stubEnv("VERCEL_TARGET_ENV", "production");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("REVALIDATE_HMAC_SECRET", "r".repeat(64));
  vi.stubEnv("OPS_TOKEN", "o".repeat(64));
  vi.stubEnv("STOREFRONT_ORIGIN", "https://shop.example");
}

describe("sendContactMessage", () => {
  it("sends the message to Magento's contactUs, trimmed, and answers ok", async () => {
    await expect(
      sendContactMessage({ ...VALID, name: "  Anna Berg ", message: " Hello \n" }),
    ).resolves.toEqual({ ok: true });
    expect(calls).toEqual([
      {
        operation: "ContactUs",
        variables: {
          input: {
            name: "Anna Berg",
            email: "anna.berg@example.com",
            telephone: "+1 (555) 010-0",
            comment: "Hello",
          },
        },
      },
    ]);
  });

  it("sends no phone when it is left out, empty or only spaces", async () => {
    await sendContactMessage({ ...VALID, telephone: undefined });
    await sendContactMessage({ ...VALID, telephone: "" });
    await sendContactMessage({ ...VALID, telephone: "   " });
    expect(calls.map((call) => (call.variables.input as { telephone: unknown }).telephone)).toEqual(
      [null, null, null],
    );
  });

  it.each([
    ["an empty name", { name: "   " }, ["name"]],
    ["an address that is not one", { email: "anna@" }, ["email"]],
    ["a phone with letters", { telephone: "call me" }, ["telephone"]],
    ["an empty message", { message: " \n " }, ["message"]],
    ["a message over 5000 characters", { message: "x".repeat(5001) }, ["message"]],
    ["a name over 255 characters", { name: "x".repeat(256) }, ["name"]],
  ])("refuses %s without asking Magento", async (_case, change, fields) => {
    await expect(sendContactMessage({ ...VALID, ...change })).resolves.toEqual({
      ok: false,
      reason: "invalid",
      fields,
    });
    expect(calls).toEqual([]);
  });

  it("refuses a field it does not know, a missing field and input that is no object", async () => {
    for (const input of [{ ...VALID, customerId: 1 }, { name: "A" }, "message", null]) {
      await expect(sendContactMessage(input)).resolves.toMatchObject({
        ok: false,
        reason: "invalid",
      });
    }
    expect(calls).toEqual([]);
  });

  it("refuses a request BotID calls a bot, on Vercel, without asking Magento", async () => {
    onVercel();
    checkBotId.mockResolvedValue({ isBot: true });
    await expect(sendContactMessage(VALID)).resolves.toEqual({ ok: false, reason: "bot" });
    expect(checkBotId).toHaveBeenCalledOnce();
    expect(calls).toEqual([]);
  });

  it("passes Magento's refusal on with its message, in the store's language", async () => {
    answer = () => ({
      errors: [
        { message: "The contact form is unavailable.", extensions: { category: "graphql-input" } },
      ],
      data: { contactUs: null },
    });
    await expect(sendContactMessage(VALID)).resolves.toEqual({
      ok: false,
      reason: "refused",
      message: "The contact form is unavailable.",
    });
  });

  it("answers unavailable when Magento cannot answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answer = () => new Response("down", { status: 503 });
    await expect(sendContactMessage(VALID)).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});
