import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canonicalPath, editorRest, signEditorRequest } from "@/lib/magento/editor-rest";
import { EditorRestNotConfigured } from "@/lib/magento/editor-rest";
import { storeFromCode } from "@/lib/store/request";

const SECRET = "e".repeat(64);
const ORIGIN_SECRET = "a".repeat(64);
const NOW = Date.UTC(2026, 10, 22, 12);
const store = () => storeFromCode("default");

type Sent = { url: string; init: RequestInit };
const sent: Sent[] = [];
let answer: () => Promise<Response>;

beforeEach(() => {
  sent.length = 0;
  answer = async () => Response.json({ ok: 1 });
  vi.stubEnv("VERCEL_TARGET_ENV", undefined);
  vi.stubEnv("CI", undefined);
  vi.stubEnv("MAGENTO_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("ORIGIN_SECRET", ORIGIN_SECRET);
  vi.stubEnv("EDITOR_HMAC_SECRET", SECRET);
  vi.stubEnv("STORE_CURRENCY", "USD");
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    sent.push({ url: String(url), init });
    return answer();
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("signEditorRequest", () => {
  it("signs as Magento does: the vector of Shubo_Content's RequestSignatureTest", () => {
    expect(
      signEditorRequest(
        "shared-vector-secret-0123456789abcdef",
        "1795000000",
        "post",
        "/rest/V1/shubo-content/editor-session/exchange?b=2&a=1",
        '{"code":"ab"}',
      ),
    ).toBe("v1=4c216d8835abbb75934b0112c1bfee946e0cd0b6f2c91d1e0cee60293981d8fc");
  });

  it("sorts the query bytewise and drops empty parts, as Varnish and Magento see it", () => {
    expect(canonicalPath("/rest/V1/x?page=2&B=1&a=3")).toBe("/rest/V1/x?B=1&a=3&page=2");
    expect(canonicalPath("/rest/V1/x?&&")).toBe("/rest/V1/x");
    expect(canonicalPath("/rest/V1/x")).toBe("/rest/V1/x");
  });
});

describe("editorRest", () => {
  it("sends a signed JSON call in the store's view, with the origin secret and the session", async () => {
    const result = await editorRest(store(), "PUT", "/document/cms-page/4/draft", {
      body: { json: "{}", lock_version: 3 },
      session: "session-token",
      now: NOW,
    });

    expect(result).toEqual({ ok: true, status: 200, data: { ok: 1 } });
    const [{ url, init }] = sent;
    expect(url).toBe(
      "http://api.shop.test:8180/rest/default/V1/shubo-content/document/cms-page/4/draft",
    );
    const body = '{"json":"{}","lock_version":3}';
    expect(init).toMatchObject({ method: "PUT", body, cache: "no-store", redirect: "manual" });
    expect(init.headers).toEqual({
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Origin-Secret": ORIGIN_SECRET,
      "X-Shubo-Timestamp": String(NOW / 1000),
      "X-Shubo-Signature": signEditorRequest(
        SECRET,
        String(NOW / 1000),
        "PUT",
        "/rest/default/V1/shubo-content/document/cms-page/4/draft",
        body,
      ),
      "X-Shubo-Editor-Session": "session-token",
    });
  });

  it("signs a GET's query in canonical order and sends no body", async () => {
    await editorRest(store(), "GET", "/document/cms-page/4/revisions?page=2", { now: NOW });
    const { init } = sent[0]!;
    expect(init.body).toBeUndefined();
    expect((init.headers as Record<string, string>)["X-Shubo-Signature"]).toBe(
      signEditorRequest(
        SECRET,
        String(NOW / 1000),
        "GET",
        "/rest/default/V1/shubo-content/document/cms-page/4/revisions?page=2",
        "",
      ),
    );
  });

  it("returns Magento's error message and parameters", async () => {
    answer = async () =>
      Response.json({ message: "stale", parameters: { lock_version: 7 } }, { status: 409 });
    await expect(
      editorRest(store(), "PUT", "/document/cms-page/4/draft", { body: {} }),
    ).resolves.toEqual({
      ok: false,
      status: 409,
      message: "stale",
      parameters: { lock_version: 7 },
    });
  });

  it("answers status 0 when Magento does not answer", async () => {
    answer = async () => {
      throw new TypeError("fetch failed");
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(editorRest(store(), "GET", "/document/cms-page/4")).resolves.toMatchObject({
      ok: false,
      status: 0,
    });
  });

  it("throws when the secret or Magento's origin is not configured", async () => {
    vi.stubEnv("EDITOR_HMAC_SECRET", undefined);
    await expect(editorRest(store(), "GET", "/document/cms-page/4")).rejects.toThrow(
      EditorRestNotConfigured,
    );
    expect(sent).toHaveLength(0);
  });
});
