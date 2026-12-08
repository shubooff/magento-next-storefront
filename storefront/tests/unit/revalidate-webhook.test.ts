import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  bearerMatches,
  BodyTooLarge,
  checkSignature,
  isDeliveryId,
  parseManualRequest,
  parseWebhookPayload,
  readBody,
  revalidationBudget,
} from "@/lib/cache/webhook";

const SECRET = "c".repeat(64);
const PREVIOUS = "p".repeat(64);
const ID = "5f0c9c1e-7c1a-4f0e-9a55-0d6d1d3b8a11";
const NOW = 1_795_083_302;

const bytes = (text: string) => new TextEncoder().encode(text);
const sign = (secret: string, timestamp: number | string, body: string) =>
  `v1=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;

describe("checkSignature", () => {
  const body = '{"version":1}';

  it("accepts the current and the previous secret", () => {
    expect(checkSignature(bytes(body), String(NOW), sign(SECRET, NOW, body), [SECRET], NOW)).toBe(
      "ok",
    );
    expect(
      checkSignature(bytes(body), String(NOW), sign(PREVIOUS, NOW, body), [SECRET, PREVIOUS], NOW),
    ).toBe("ok");
  });

  it("rejects another secret, a changed body and a changed timestamp", () => {
    expect(
      checkSignature(bytes(body), String(NOW), sign("x".repeat(64), NOW, body), [SECRET], NOW),
    ).toBe("invalid");
    expect(
      checkSignature(bytes(`${body} `), String(NOW), sign(SECRET, NOW, body), [SECRET], NOW),
    ).toBe("invalid");
    expect(
      checkSignature(bytes(body), String(NOW - 1), sign(SECRET, NOW, body), [SECRET], NOW),
    ).toBe("invalid");
  });

  it("rejects a timestamp more than 300 s away, either way", () => {
    for (const ts of [NOW - 301, NOW + 301]) {
      expect(checkSignature(bytes(body), String(ts), sign(SECRET, ts, body), [SECRET], NOW)).toBe(
        "stale",
      );
    }
    const edge = NOW - 300;
    expect(checkSignature(bytes(body), String(edge), sign(SECRET, edge, body), [SECRET], NOW)).toBe(
      "ok",
    );
  });

  it("rejects missing or malformed headers without throwing", () => {
    const good = sign(SECRET, NOW, body);
    expect(checkSignature(bytes(body), null, good, [SECRET], NOW)).toBe("invalid");
    expect(checkSignature(bytes(body), "12.5", good, [SECRET], NOW)).toBe("invalid");
    expect(checkSignature(bytes(body), String(NOW), null, [SECRET], NOW)).toBe("invalid");
    expect(checkSignature(bytes(body), String(NOW), good.slice(0, -2), [SECRET], NOW)).toBe(
      "invalid",
    );
    expect(
      checkSignature(bytes(body), String(NOW), good.replace("v1=", "v2="), [SECRET], NOW),
    ).toBe("invalid");
    expect(checkSignature(bytes(body), String(NOW), good.toUpperCase(), [SECRET], NOW)).toBe(
      "invalid",
    );
  });
});

describe("parseWebhookPayload", () => {
  const payload = (extra: Record<string, unknown>) =>
    JSON.stringify({ version: 1, id: ID, mode: "tags", tags: [], immediate: [], ...extra });

  it("splits immediate tags from the others", () => {
    expect(
      parseWebhookPayload(
        payload({
          tags: ["cat_p_1", "sku:sh-1", "cms_b_7", "config:default", "cat_p_1"],
          immediate: ["cms_b_7", "config:default"],
          collapsed: { cat_p: 3 },
        }),
        ID,
      ),
    ).toEqual({
      mode: "tags",
      immediate: ["cms_b_7", "config:default"],
      others: ["cat_p_1", "sku:sh-1"],
    });
  });

  it("reads mode all", () => {
    expect(parseWebhookPayload(payload({ mode: "all" }), ID)).toEqual({ mode: "all" });
  });

  it("rejects malformed batches", () => {
    const bad = [
      "not json",
      "[]",
      payload({ version: 2 }),
      payload({ id: "another" }),
      payload({ mode: "some" }),
      payload({ tags: "cat_p_1" }),
      payload({ tags: [1] }),
      payload({ tags: ["a,b"] }),
      payload({ tags: [""] }),
      payload({ tags: ["x".repeat(257)] }),
      payload({ tags: Array.from({ length: 129 }, (_, i) => `cat_p_${i + 1}`) }),
      // An immediate tag must be one of the tags, and never bare or a catalogue tag.
      payload({ tags: ["cms_b_7"], immediate: ["cms_b_8"] }),
      payload({ tags: ["cms_b"], immediate: ["cms_b"] }),
      payload({ tags: ["cat_p_1"], immediate: ["cat_p_1"] }),
      payload({ tags: ["magento:all"], immediate: ["magento:all"] }),
    ];
    for (const raw of bad) expect(parseWebhookPayload(raw, ID), raw).toBeNull();
  });
});

describe("parseWebhookPayload's schema", () => {
  // What Shubo_NextCache's Batch::body writes, besides the fields the handler uses.
  const batch = {
    version: 1,
    id: ID,
    sent_at: "2026-11-27T10:00:00Z",
    mode: "tags",
    tags: ["cat_p_1", "cms_b_7"],
    immediate: ["cms_b_7"],
    collapsed: { cat_p: 240 },
    oldest_change_at: "2026-11-27T09:59:00Z",
    attempt: 2,
  };
  const raw = (body: Record<string, unknown>) => JSON.stringify(body);

  it("reads the bridge's whole body, with collapsed {} as PHP writes an empty one", () => {
    expect(parseWebhookPayload(raw({ ...batch, collapsed: {} }), ID)).toEqual({
      mode: "tags",
      immediate: ["cms_b_7"],
      others: ["cat_p_1"],
    });
    expect(parseWebhookPayload(raw({ ...batch, immediate: null }), ID)?.mode).toBe("tags");
    expect(parseWebhookPayload(raw({ ...batch, mode: "all", tags: [] }), ID)).toEqual({
      mode: "all",
    });
  });

  it("refuses an unknown key, a wrong type or an oversize value", () => {
    const bad: Record<string, unknown>[] = [
      { ...batch, extra: 1 },
      { ...batch, mode: "all", extra: 1 },
      { ...batch, version: "1" },
      { ...batch, attempt: "2" },
      { ...batch, attempt: -1 },
      { ...batch, collapsed: { cat_p: "240" } },
      { ...batch, collapsed: [] },
      { ...batch, sent_at: 1 },
      { ...batch, immediate: "cms_b_7" },
      { ...batch, mode: "all", tags: ["a,b"] },
      { ...batch, sent_at: "x".repeat(65) },
      { ...batch, id: `${ID}${"0".repeat(64)}` },
      { ...batch, immediate: Array.from({ length: 129 }, () => "cms_b_7") },
    ];
    for (const body of bad) expect(parseWebhookPayload(raw(body), ID), raw(body)).toBeNull();
    const missing = { ...batch } as Record<string, unknown>;
    delete missing.tags;
    expect(parseWebhookPayload(raw(missing), ID)).toBeNull();
  });
});

describe("parseManualRequest", () => {
  it("reads tags, expire and all", () => {
    expect(parseManualRequest('{"tags":["cat_p_1","cat_p_1","cms_b_footer"]}')).toEqual({
      tags: ["cat_p_1", "cms_b_footer"],
      expire: false,
    });
    expect(parseManualRequest('{"tags":["cms_p_3"],"expire":true}')).toEqual({
      tags: ["cms_p_3"],
      expire: true,
    });
    expect(parseManualRequest('{"all":true}')).toEqual({ tags: ["magento:all"], expire: false });
  });

  it("caps tags at 20 and refuses expiring bare tags", () => {
    const tags = (n: number) =>
      JSON.stringify({ tags: Array.from({ length: n }, (_, i) => `t${i}`) });
    expect(parseManualRequest(tags(20))?.tags).toHaveLength(20);
    expect(parseManualRequest(tags(21))).toBeNull();
    expect(parseManualRequest('{"tags":[]}')).toBeNull();
    expect(parseManualRequest('{"tags":["cat_p"],"expire":true}')).toBeNull();
    expect(parseManualRequest('{"tags":["magento:all"],"expire":true}')).toBeNull();
    expect(parseManualRequest('{"tags":["a,b"]}')).toBeNull();
    expect(parseManualRequest('{"tags":["x"],"other":1}')).toBeNull();
    expect(parseManualRequest('{"all":true,"tags":["x"]}')).toBeNull();
    expect(parseManualRequest('{"tags":["x"],"expire":"yes"}')).toBeNull();
  });

  it("refuses an unknown key, a wrong type or an oversize value", () => {
    for (const raw of [
      '{"all":true,"extra":1}',
      '{"all":true,"expire":false}',
      '{"all":false}',
      '{"all":"true"}',
      '{"tags":"cat_p_1"}',
      '{"tags":[1]}',
      `{"tags":["${"x".repeat(257)}"]}`,
      "null",
      "[]",
      "not json",
    ]) {
      expect(parseManualRequest(raw), raw).toBeNull();
    }
  });
});

describe("helpers", () => {
  it("matches a Bearer token exactly", () => {
    expect(bearerMatches(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(bearerMatches(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(bearerMatches(`bearer ${SECRET}`, SECRET)).toBe(false);
    expect(bearerMatches(SECRET, SECRET)).toBe(false);
    expect(bearerMatches(null, SECRET)).toBe(false);
  });

  it("accepts only UUID delivery IDs", () => {
    expect(isDeliveryId(ID)).toBe(true);
    expect(isDeliveryId("revalidate:delivery:x")).toBe(false);
    expect(isDeliveryId(null)).toBe(false);
  });

  it("keeps production and staging together under 40 calls per second over 30 s", () => {
    const over30s = (d: "production" | "staging") => {
      const { perSecond, burst } = revalidationBudget(d);
      return (perSecond * 30 + burst) / 30;
    };
    expect(over30s("production") + over30s("staging")).toBeLessThanOrEqual(40);
  });

  it("stops reading a body past its limit", async () => {
    const request = (size: number) =>
      new Request("http://x/", { method: "POST", body: "a".repeat(size) });
    expect((await readBody(request(10), 10)).byteLength).toBe(10);
    await expect(readBody(request(11), 10)).rejects.toBeInstanceOf(BodyTooLarge);
  });
});
