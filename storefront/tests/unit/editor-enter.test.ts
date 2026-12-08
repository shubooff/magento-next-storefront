import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/[store]/(editor)/editor/enter/route";
import { readEditorSession } from "@/lib/session/cookies";

type Options = Record<string, unknown>;
const jar = vi.hoisted(() => new Map<string, { value: string; options?: Options }>());
const host = vi.hoisted(() => ({ value: "shop.test:3000" }));
// The handler waits for the request first (so it is never prerendered), which needs Next's request scope.
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const entry = jar.get(name);
      return entry ? { name, value: entry.value } : undefined;
    },
    set: (name: string, value: string, options?: Options) => jar.set(name, { value, options }),
  }),
  headers: async () => new Headers({ host: host.value }),
}));

const CODE = "c".repeat(64);
const TOKEN = "d".repeat(64);
const NOW = Date.UTC(2026, 10, 22, 12);
const started = {
  token: TOKEN,
  expires_at: NOW / 1000 + 8 * 3600,
  store_code: "default",
  entity_type: "cms-page",
  entity_id: 42,
  permissions: ["cms-page:edit", "cms-page:publish"],
};

const calls: { url: string; body: string }[] = [];
let answer: () => Response;

beforeEach(() => {
  jar.clear();
  calls.length = 0;
  host.value = "shop.test:3000";
  answer = () => Response.json(started);
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("VERCEL_TARGET_ENV", undefined);
  vi.stubEnv("CI", undefined);
  vi.stubEnv("STOREFRONT_ORIGIN", "http://shop.test:3000");
  vi.stubEnv("STORE_CURRENCY", "USD");
  vi.stubEnv("SESSION_SEAL_SECRET", "s".repeat(40));
  vi.stubEnv("MAGENTO_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("ORIGIN_SECRET", "a".repeat(64));
  vi.stubEnv("EDITOR_HMAC_SECRET", "e".repeat(64));
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    calls.push({ url: String(url), body: String(init.body) });
    return answer();
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// The server's own host, as `next start` puts it in request.url; the browser used shop.test.
const enter = (query: string) =>
  GET(new NextRequest(`http://localhost:3000/default/editor/enter${query}`));

describe("/editor/enter", () => {
  it("exchanges the code, sets sf_editor and sends the browser on with a relative 303", async () => {
    const response = await enter(`?code=${CODE}`);

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/editor/cms-page/42");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(calls).toEqual([
      {
        url: "http://api.shop.test:8180/rest/default/V1/shubo-content/editor-session/exchange",
        body: JSON.stringify({ code: CODE }),
      },
    ]);
    expect(jar.get("sf_editor")?.options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/editor",
      maxAge: 8 * 3600,
    });
    expect(jar.get("sf_editor")?.value).not.toContain(TOKEN);
    await expect(readEditorSession()).resolves.toEqual({
      token: TOKEN,
      expiresAt: started.expires_at,
      store: "default",
      permissions: ["cms-page:edit", "cms-page:publish"],
    });
  });

  it.each([
    [401, 401, "used"],
    [403, 403, "forbidden"],
    [404, 404, "gone"],
    [409, 400, "wrongStore"],
    [400, 502, "failed"],
    [500, 502, "failed"],
  ])("answers Magento's %i with %i (%s) and sets no cookie", async (magento, status, reason) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answer = () => Response.json({ message: "no" }, { status: magento });
    const response = await enter(`?code=${CODE}`);

    expect(response.status).toBe(status);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(await response.text()).toContain(`data-reason="${reason}"`);
    expect(jar.has("sf_editor")).toBe(false);
  });

  it("refuses a malformed code without asking Magento", async () => {
    for (const query of ["", "?code=", `?code=${CODE.toUpperCase()}`, `?code=${CODE}0`]) {
      expect((await enter(query)).status).toBe(400);
    }
    expect(calls).toHaveLength(0);
  });

  it("refuses an answer of another shape", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answer = () => Response.json({ ...started, admin: "x" });
    expect((await enter(`?code=${CODE}`)).status).toBe(502);
    answer = () => Response.json({ ...started, entity_type: "product" });
    expect((await enter(`?code=${CODE}`)).status).toBe(502);
    expect(jar.has("sf_editor")).toBe(false);
  });

  it("refuses an answer for another store than the request's", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answer = () => Response.json({ ...started, store_code: "fr" });
    expect((await enter(`?code=${CODE}`)).status).toBe(502);
    expect(jar.has("sf_editor")).toBe(false);
  });

  it("is not there without EDITOR_HMAC_SECRET or MAGENTO_ORIGIN", async () => {
    vi.stubEnv("EDITOR_HMAC_SECRET", undefined);
    expect((await enter(`?code=${CODE}`)).status).toBe(404);
    vi.stubEnv("EDITOR_HMAC_SECRET", "e".repeat(64));
    // Unset only in CI, where the browser tests give it the fixture origin.
    vi.stubEnv("CI", "true");
    vi.stubEnv("MAGENTO_ORIGIN", undefined);
    expect((await enter(`?code=${CODE}`)).status).toBe(404);
    expect(calls).toHaveLength(0);
  });
});
