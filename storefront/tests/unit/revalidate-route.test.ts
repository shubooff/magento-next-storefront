import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  invalidate: [] as string[][],
  remove: [] as string[][],
  failure: null as Error | null,
}));
const store = vi.hoisted(() => ({
  values: new Map<string, string>(),
  tokens: true,
  down: false,
  taken: [] as number[],
}));

vi.mock("@/lib/platform/invalidation", async () => {
  class PurgeApiMissing extends Error {}
  return {
    PurgeApiMissing,
    invalidateByTag: async (tags: string[]) => {
      if (calls.failure) throw calls.failure;
      calls.invalidate.push([...tags]);
    },
    dangerouslyDeleteByTag: async (tags: string[]) => {
      if (calls.failure) throw calls.failure;
      calls.remove.push([...tags]);
    },
  };
});
vi.mock("@/lib/platform/redis", () => ({
  read: async (key: string) => {
    if (store.down) throw new Error("down");
    return store.values.get(key) ?? null;
  },
  setEx: async (key: string, value: string) => {
    if (store.down) throw new Error("down");
    store.values.set(key, value);
  },
  takeTokens: async (_key: string, count: number) => {
    if (store.down) throw new Error("down");
    store.taken.push(count);
    return store.tokens;
  },
}));

import { POST as manual } from "@/app/api/revalidate/manual/route";
import { POST as webhook } from "@/app/api/revalidate/route";
import { PurgeApiMissing } from "@/lib/platform/invalidation";

const SECRET = "w".repeat(64);
const PREVIOUS = "v".repeat(64);
const OPS = "o".repeat(40);
const ID = "5f0c9c1e-7c1a-4f0e-9a55-0d6d1d3b8a11";

function signed(
  payload: Record<string, unknown>,
  { secret = SECRET, timestamp = Math.floor(Date.now() / 1000), id = ID } = {},
): Request {
  const body = JSON.stringify({ version: 1, id, ...payload });
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return new Request("http://shop.test/api/revalidate", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-shubo-delivery": id,
      "x-shubo-timestamp": String(timestamp),
      "x-shubo-signature": `v1=${signature}`,
    },
    body,
  });
}

const batch = {
  mode: "tags",
  tags: ["cat_p_1", "sku:sh-1", "cms_b_7"],
  immediate: ["cms_b_7"],
  collapsed: {},
};

beforeEach(() => {
  vi.stubEnv("REVALIDATE_HMAC_SECRET", SECRET);
  vi.stubEnv("REVALIDATE_HMAC_SECRET_PREVIOUS", PREVIOUS);
  vi.stubEnv("OPS_TOKEN", OPS);
  calls.invalidate = [];
  calls.remove = [];
  calls.failure = null;
  store.values.clear();
  store.tokens = true;
  store.down = false;
  store.taken = [];
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/revalidate", () => {
  it("answers 404 when no secret is configured", async () => {
    vi.stubEnv("REVALIDATE_HMAC_SECRET", "");
    expect((await webhook(signed(batch))).status).toBe(404);
  });

  it("expires immediate tags, invalidates the rest, one call each, then records the delivery", async () => {
    const response = await webhook(signed(batch));
    expect(response.status).toBe(200);
    expect(calls.remove).toEqual([["cms_b_7"]]);
    expect(calls.invalidate).toEqual([["cat_p_1", "sku:sh-1"]]);
    expect(store.taken).toEqual([2]);
    expect(store.values.has(`revalidate:delivery:${ID}`)).toBe(true);
  });

  it("invalidates magento:all for mode all", async () => {
    expect((await webhook(signed({ mode: "all", tags: [] }))).status).toBe(200);
    expect(calls.invalidate).toEqual([["magento:all"]]);
    expect(calls.remove).toEqual([]);
  });

  it("accepts the previous secret during a rotation", async () => {
    expect((await webhook(signed(batch, { secret: PREVIOUS }))).status).toBe(200);
  });

  it("changes nothing for a wrong signature, a stale timestamp or a replayed delivery", async () => {
    expect((await webhook(signed(batch, { secret: "x".repeat(64) }))).status).toBe(401);
    const stale = Math.floor(Date.now() / 1000) - 301;
    expect((await webhook(signed(batch, { timestamp: stale }))).status).toBe(401);
    expect(calls.invalidate).toEqual([]);
    expect(calls.remove).toEqual([]);

    expect((await webhook(signed(batch))).status).toBe(200);
    const replay = await webhook(signed(batch));
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ replay: true });
    expect(calls.invalidate).toHaveLength(1);
    expect(calls.remove).toHaveLength(1);
  });

  it("refuses a tampered body even with valid headers", async () => {
    const request = signed(batch);
    const tampered = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify({ version: 1, id: ID, mode: "all", tags: [] }),
    });
    expect((await webhook(tampered)).status).toBe(401);
    expect(calls.invalidate).toEqual([]);
  });

  it("answers 400 for a malformed payload and invalidates nothing", async () => {
    expect((await webhook(signed({ ...batch, immediate: ["cat_p_1"] }))).status).toBe(400);
    expect((await webhook(signed(batch, { id: "not-a-uuid" }))).status).toBe(400);
    expect(calls.invalidate).toEqual([]);
    expect(store.values.size).toBe(0);
  });

  it("answers 429 without calls when the budget is exhausted or Redis is down", async () => {
    store.tokens = false;
    expect((await webhook(signed(batch))).status).toBe(429);
    store.tokens = true;
    store.down = true;
    expect((await webhook(signed(batch))).status).toBe(429);
    expect(calls.invalidate).toEqual([]);
    expect(calls.remove).toEqual([]);
  });

  it("does not record the delivery when an invalidation is rejected, so a retry is processed", async () => {
    calls.failure = Object.assign(new Error("rate limited"), { status: 429 });
    expect((await webhook(signed(batch))).status).toBe(429);
    expect(store.values.size).toBe(0);

    calls.failure = new PurgeApiMissing("no purge API");
    expect((await webhook(signed(batch))).status).toBe(503);
    expect(store.values.size).toBe(0);

    calls.failure = null;
    expect((await webhook(signed(batch))).status).toBe(200);
    expect(calls.invalidate).toEqual([["cat_p_1", "sku:sh-1"]]);
  });

  it("refuses a body over 64 KB", async () => {
    const request = new Request("http://shop.test/api/revalidate", {
      method: "POST",
      body: "x".repeat(64 * 1024 + 1),
    });
    expect((await webhook(request)).status).toBe(413);
  });
});

describe("POST /api/revalidate/manual", () => {
  const request = (body: unknown, token = OPS) =>
    new Request("http://shop.test/api/revalidate/manual", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });

  it("answers 404 without OPS_TOKEN and 401 with a wrong token", async () => {
    expect((await manual(request({ tags: ["cat_p_1"] }, "x".repeat(40)))).status).toBe(401);
    vi.stubEnv("OPS_TOKEN", "");
    expect((await manual(request({ tags: ["cat_p_1"] }))).status).toBe(404);
    expect(calls.invalidate).toEqual([]);
  });

  it("invalidates, expires, or invalidates everything", async () => {
    expect((await manual(request({ tags: ["cat_p_1", "cms_b_footer"] }))).status).toBe(200);
    expect((await manual(request({ tags: ["cms_p_4"], expire: true }))).status).toBe(200);
    expect((await manual(request({ all: true }))).status).toBe(200);
    expect(calls.invalidate).toEqual([["cat_p_1", "cms_b_footer"], ["magento:all"]]);
    expect(calls.remove).toEqual([["cms_p_4"]]);
  });

  it("refuses more than 20 tags", async () => {
    const tags = Array.from({ length: 21 }, (_, i) => `cat_p_${i + 1}`);
    expect((await manual(request({ tags }))).status).toBe(400);
  });
});
