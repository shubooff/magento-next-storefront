import { describe, expect, it, vi } from "vitest";

import { browserContext, requestStore } from "@/lib/session/context";
import { hasCartCookie, hasEditorCookie, hasSessionCookie } from "@/lib/session/request";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

function requestWith(cookies: Record<string, string>) {
  return {
    cookies: {
      get: (name: string) => (name in cookies ? { name, value: cookies[name]! } : undefined),
    },
  } as Parameters<typeof hasSessionCookie>[0];
}

describe("cookie presence for the proxy", () => {
  it("sees each cookie by name without unsealing it", () => {
    const request = requestWith({ sf_session: "v1.x.y", sf_cart: "anything", sf_editor: "z" });
    expect(hasSessionCookie(request)).toBe(true);
    expect(hasCartCookie(request)).toBe(true);
    expect(hasEditorCookie(request)).toBe(true);
  });

  it("treats a missing or empty cookie as absent", () => {
    const request = requestWith({ sf_session: "" });
    expect(hasSessionCookie(request)).toBe(false);
    expect(hasCartCookie(request)).toBe(false);
    expect(hasEditorCookie(request)).toBe(false);
  });
});

describe("requestStore", () => {
  it("maps the request's host to its store", async () => {
    incoming.headers = new Headers({ host: "shop.test:3000" });
    await expect(requestStore()).resolves.toMatchObject({ code: "default", currency: "USD" });
  });

  it("is the default store without a host", async () => {
    incoming.headers = new Headers();
    await expect(requestStore()).resolves.toMatchObject({ code: "default" });
  });
});

describe("browserContext", () => {
  it("forwards the user agent and the first X-Forwarded-For address", async () => {
    incoming.headers = new Headers({
      "user-agent": "Mozilla/5.0 Test",
      "x-forwarded-for": "203.0.113.9, 10.0.0.1",
    });
    await expect(browserContext()).resolves.toEqual({
      userAgent: "Mozilla/5.0 Test",
      ip: "203.0.113.9",
    });
  });

  it("accepts an IPv6 address", async () => {
    incoming.headers = new Headers({ "x-forwarded-for": "::ffff:127.0.0.1" });
    await expect(browserContext()).resolves.toEqual({ ip: "::ffff:127.0.0.1" });
  });

  it("drops an address that is not an IP, and caps the user agent", async () => {
    incoming.headers = new Headers({
      "user-agent": "x".repeat(2000),
      "x-forwarded-for": "evil.example; DROP",
    });
    const context = await browserContext();
    expect(context.ip).toBeUndefined();
    expect(context.userAgent).toHaveLength(512);
  });

  it.each(["203.0.113.9:443", "dead.beef", "::::", "..", "999.1.1.1"])(
    "drops %j, which only looks like an address",
    async (value) => {
      incoming.headers = new Headers({ "x-forwarded-for": value });
      await expect(browserContext()).resolves.toEqual({});
    },
  );

  it("is empty when the browser sent neither", async () => {
    incoming.headers = new Headers();
    await expect(browserContext()).resolves.toEqual({});
  });
});
