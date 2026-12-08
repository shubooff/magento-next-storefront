import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, HEAD } from "@/app/[store]/(shop)/customer/account/confirm/route";

// Magento's account confirmation link (P5-2, spec 05 section 3): `confirmEmail`, then sign-in with
// the outcome. A second click or a mail scanner's prefetch finds the account already active, which
// reads as confirmed (#358's review).

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => new Headers({ host: "shop.test:3000", "user-agent": "UA" }),
}));

const calls: Record<string, unknown>[] = [];
let answer: () => Response;

beforeEach(() => {
  calls.length = 0;
  vi.stubEnv("STOREFRONT_ORIGIN", "http://shop.test:3000");
  vi.stubEnv("STORE_CURRENCY", "USD");
  vi.stubEnv("SESSION_SEAL_SECRET", "s".repeat(40));
  vi.stubEnv("MAGENTO_GRAPHQL_URL", "http://api.shop.test:8180/graphql");
  vi.stubEnv("MAGENTO_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("MAGENTO_MEDIA_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("ORIGIN_SECRET", "a".repeat(64));
  vi.stubEnv("REDIS_URL", "redis://127.0.0.1:6380");
  answer = () =>
    Response.json({ data: { confirmEmail: { customer: { email: "a@example.com" } } } });
  vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)).variables);
    return answer();
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const refusal = (message: string) => () =>
  Response.json({
    errors: [{ message, extensions: { category: "graphql-input" } }],
    data: { confirmEmail: null },
  });

async function open(query: string) {
  const response = await GET(
    new NextRequest(`http://shop.test:3000/default/customer/account/confirm/?${query}`),
  );
  return { status: response.status, location: response.headers.get("location") };
}

describe("/customer/account/confirm", () => {
  const link = "id=7&key=abc123&email=a%40example.com&back_url=";

  it("confirms the account with the link's address and key, then goes to sign-in", async () => {
    await expect(open(link)).resolves.toEqual({
      status: 303,
      location: "/sign-in?confirmed=1",
    });
    expect(calls).toEqual([{ email: "a@example.com", key: "abc123" }]);
  });

  it("reads an account that is already active as confirmed", async () => {
    answer = refusal("The account is already active.");
    await expect(open(link)).resolves.toMatchObject({ location: "/sign-in?confirmed=1" });
  });

  it("says a key Magento does not know no longer works", async () => {
    answer = refusal("This confirmation key is invalid or has expired.");
    await expect(open(link)).resolves.toMatchObject({ location: "/sign-in?confirmed=0" });
  });

  it("calls nothing for a link without its address or with a malformed key", async () => {
    await expect(open("id=7&key=abc123")).resolves.toMatchObject({
      location: "/sign-in?confirmed=0",
    });
    await expect(open("key=../x&email=a%40example.com")).resolves.toMatchObject({
      location: "/sign-in?confirmed=0",
    });
    expect(calls).toEqual([]);
  });

  // A link checker or mail gateway sends HEAD and expects it to change nothing (D-136).
  it("answers HEAD where GET would go, without calling Magento", async () => {
    const head = async (query: string) => {
      const response = await HEAD(
        new NextRequest(`http://shop.test:3000/default/customer/account/confirm/?${query}`, {
          method: "HEAD",
        }),
      );
      return { status: response.status, location: response.headers.get("location") };
    };
    await expect(head(link)).resolves.toEqual({ status: 303, location: "/sign-in?confirmed=1" });
    await expect(head("id=7&key=abc123")).resolves.toEqual({
      status: 303,
      location: "/sign-in?confirmed=0",
    });
    expect(calls).toEqual([]);
  });
});
