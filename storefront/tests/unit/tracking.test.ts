import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readTracking } from "@/lib/order/read";
import { storeFromHost } from "@/lib/store/request";

// Magento's tracking link (P6-11, D-245): what the page reads for its hash. A hash of another shape
// asks Magento nothing, every refusal is one answer, and Magento not answering is another.

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
}));

const HASH = "c2hpcF9pZDo0MjphYmNkZWY~";
const STORE = () => storeFromHost("shop.test:3000");

let answer: () => Response;
const asked: { variables: unknown; authorization: string | null; cache: unknown }[] = [];
const errors = vi.spyOn(console, "error");

beforeEach(() => {
  asked.length = 0;
  errors.mockReset().mockImplementation(() => {});
  vi.stubEnv("STOREFRONT_ORIGIN", "http://shop.test:3000");
  vi.stubEnv("STORE_CURRENCY", "USD");
  vi.stubEnv("SESSION_SEAL_SECRET", "s".repeat(40));
  vi.stubEnv("MAGENTO_GRAPHQL_URL", "http://api.shop.test:8180/graphql");
  vi.stubEnv("MAGENTO_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("MAGENTO_MEDIA_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("ORIGIN_SECRET", "a".repeat(64));
  vi.stubEnv("REDIS_URL", "redis://127.0.0.1:6380");
  vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => {
    expect(init.method).toBe("POST");
    asked.push({
      variables: (JSON.parse(String(init.body)) as { variables: unknown }).variables,
      authorization: new Headers(init.headers).get("authorization"),
      cache: init.cache,
    });
    return answer();
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const refusal = (category?: string) => () =>
  Response.json({
    errors: [{ message: "refused", ...(category && { extensions: { category } }) }],
    data: null,
  });

describe("readTracking", () => {
  it("answers each shipment's carrier and number, asked without the visitor's session", async () => {
    answer = () =>
      Response.json({
        data: {
          shipmentTrackingByHash: {
            shipments: [
              { tracking: [{ title: "Harbour Post", number: "HP-42" }] },
              { tracking: [{ title: "Van", number: null }] },
              { tracking: [] },
            ],
          },
        },
      });
    await expect(readTracking(STORE(), { hash: HASH, utm_source: "mail" })).resolves.toEqual({
      kind: "shipments",
      shipments: [
        [{ title: "Harbour Post", number: "HP-42" }],
        [{ title: "Van", number: null }],
        [],
      ],
    });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ variables: { hash: HASH }, authorization: null });
  });

  it("asks Magento nothing for a hash Magento never writes", async () => {
    for (const hash of [
      undefined,
      "",
      "a b",
      "abc=",
      "~~",
      "abc~~~",
      `${HASH}\n`,
      "a".repeat(256),
      [HASH, HASH],
    ]) {
      await expect(readTracking(STORE(), { hash })).resolves.toEqual({ kind: "invalid" });
    }
    expect(asked).toEqual([]);
  });

  it("says one thing for every link Magento refuses", async () => {
    answer = refusal("graphql-no-such-entity");
    await expect(readTracking(STORE(), { hash: HASH })).resolves.toEqual({ kind: "invalid" });
    expect(errors).not.toHaveBeenCalled();
  });

  it("does not call a link wrong when Magento gave no answer, and logs no hash", async () => {
    const answered = (shipments: unknown) => () =>
      Response.json({ data: { shipmentTrackingByHash: { shipments } } });
    for (const failure of [
      // Not an answer our module gives: said and logged, never shown as an empty page (#768).
      answered([]),
      answered([null]),
      answered([{ tracking: [null] }]),
      () => new Response("down", { status: 503 }),
      refusal(),
      () => {
        throw new TypeError("fetch failed");
      },
    ]) {
      answer = failure;
      await expect(readTracking(STORE(), { hash: HASH })).resolves.toEqual({ kind: "unavailable" });
    }
    expect(errors).toHaveBeenCalled();
    expect(JSON.stringify(errors.mock.calls)).not.toContain(HASH);
  });
});
