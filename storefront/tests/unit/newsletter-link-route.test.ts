import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  GET as confirm,
  HEAD as confirmHead,
} from "@/app/[store]/(shop)/newsletter/subscriber/confirm/[[...link]]/route";
import {
  GET as unsubscribe,
  HEAD as unsubscribeHead,
} from "@/app/[store]/(shop)/newsletter/subscriber/unsubscribe/[[...link]]/route";

// The newsletter e-mails' links (P5-5, D-136): the path's ID and code go to Magento's mutation,
// then a 303 to the static page of the outcome. A link the strict schema refuses reaches no one.

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => new Headers({ host: "shop.test:3000", "user-agent": "UA" }),
}));

const calls: { query: string; variables: Record<string, unknown> }[] = [];
let answer: () => Response;

const CODE = "abcdefghijklmnopqrstuvwxyz012345";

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
  answer = () => {
    const query = calls.at(-1)?.query ?? "";
    return Response.json({
      data: query.includes("confirmNewsletterSubscription")
        ? { confirmNewsletterSubscription: { status: "SUBSCRIBED" } }
        : { unsubscribeNewsletterByCode: { status: "UNSUBSCRIBED" } },
    });
  };
  vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as (typeof calls)[number];
    calls.push(body);
    return answer();
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Handler = typeof confirm;

async function open(handler: Handler, link: string[] | undefined) {
  const response = await handler(
    new NextRequest(
      `http://shop.test:3000/default/newsletter/subscriber/x/${(link ?? []).join("/")}/`,
    ),
    { params: Promise.resolve({ store: "default", ...(link ? { link } : {}) }) },
  );
  return {
    status: response.status,
    location: response.headers.get("location"),
    cache: response.headers.get("cache-control"),
    referrer: response.headers.get("referrer-policy"),
  };
}

const refusal = () =>
  Response.json({
    errors: [
      { message: "This newsletter link is not valid.", extensions: { category: "graphql-input" } },
    ],
    data: null,
  });

describe("the newsletter links", () => {
  it("confirms with the link's ID and code, then says so on a page nobody caches", async () => {
    await expect(open(confirm, ["id", "42", "code", CODE])).resolves.toEqual({
      status: 303,
      location: "/newsletter/confirmed",
      cache: "no-store",
      referrer: "no-referrer",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.query).toContain("confirmNewsletterSubscription");
    expect(calls[0]!.variables).toEqual({ id: 42, code: CODE });
  });

  it("unsubscribes with the link's ID and code", async () => {
    await expect(open(unsubscribe, ["id", "42", "code", CODE])).resolves.toMatchObject({
      status: 303,
      location: "/newsletter/unsubscribed",
    });
    expect(calls[0]!.query).toContain("unsubscribeNewsletterByCode");
    expect(calls[0]!.variables).toEqual({ id: 42, code: CODE });
  });

  it("says a link Magento refuses does not work", async () => {
    answer = refusal;
    await expect(open(confirm, ["id", "42", "code", CODE])).resolves.toMatchObject({
      location: "/newsletter/link-invalid",
    });
    await expect(open(unsubscribe, ["id", "42", "code", CODE])).resolves.toMatchObject({
      location: "/newsletter/link-invalid",
    });
  });

  it("says try again when Magento cannot answer", async () => {
    answer = () => new Response("Bad gateway", { status: 502 });
    await expect(open(unsubscribe, ["id", "42", "code", CODE])).resolves.toMatchObject({
      location: "/newsletter/link-failed",
    });
  });

  it("asks Magento nothing for a link the schema refuses", async () => {
    for (const link of [
      undefined,
      ["id", "42"],
      ["code", CODE, "id", "42"],
      ["id", "0", "code", CODE],
      ["id", "042", "code", CODE],
      ["id", "2147483648", "code", CODE],
      ["id", "42", "code", ""],
      ["id", "42", "code", "abc-def"],
      ["id", "42", "code", "a".repeat(65)],
      ["id", "42", "code", CODE, "extra", "1"],
      ["ID", "42", "code", CODE],
    ]) {
      await expect(open(confirm, link), JSON.stringify(link)).resolves.toMatchObject({
        status: 303,
        location: "/newsletter/link-invalid",
      });
    }
    expect(calls).toEqual([]);
  });

  // A link checker or mail gateway sends HEAD and expects it to change nothing.
  it("answers HEAD where GET would go for a link Magento takes, without calling Magento", async () => {
    await expect(open(confirmHead, ["id", "42", "code", CODE])).resolves.toMatchObject({
      status: 303,
      location: "/newsletter/confirmed",
      cache: "no-store",
    });
    await expect(open(unsubscribeHead, ["id", "42", "code", CODE])).resolves.toMatchObject({
      status: 303,
      location: "/newsletter/unsubscribed",
    });
    await expect(open(unsubscribeHead, ["id", "42"])).resolves.toMatchObject({
      location: "/newsletter/link-invalid",
    });
    expect(calls).toEqual([]);
  });
});
