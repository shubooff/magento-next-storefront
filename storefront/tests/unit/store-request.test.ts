import { afterEach, describe, expect, it, vi } from "vitest";

import { storeCodes, storeFromCode, storeFromHost } from "@/lib/store/request";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("storeFromCode", () => {
  it("returns the context of a known store", () => {
    expect(storeFromCode("default").code).toBe("default");
  });

  it("returns an equal frozen context each time", () => {
    const store = storeFromCode("default");
    expect(storeFromCode("default")).toEqual(store);
    expect(Object.isFrozen(store)).toBe(true);
  });

  it("carries the configured currency", () => {
    vi.stubEnv("STORE_CURRENCY", "EUR");
    expect(storeFromCode("default")).toEqual({ code: "default", currency: "EUR" });
  });

  it("throws, naming the variable, when the currency is invalid", () => {
    vi.stubEnv("STORE_CURRENCY", "usd");
    expect(() => storeFromCode("default")).toThrow(/STORE_CURRENCY/);
  });

  it.each(["", "Default", "admin", "constructor", "__proto__", "default "])(
    "throws on the unknown code %j",
    (code) => {
      expect(() => storeFromCode(code)).toThrow(/Unknown store code/);
    },
  );

  it("exposes a frozen list of store codes", () => {
    expect(Object.isFrozen(storeCodes)).toBe(true);
  });

  it("covers every listed store code", () => {
    for (const code of storeCodes) expect(storeFromCode(code).code).toBe(code);
  });
});

describe("storeFromHost", () => {
  it.each([
    null,
    undefined,
    "",
    "shop.test:3000",
    "SHOP.TEST",
    "my-branch-abc123.vercel.app",
    "[::1]:3000",
    "constructor",
    "__proto__",
    "localhost.",
  ])("maps the host %j to the default store", (host) => {
    expect(storeFromHost(host)).toEqual(storeFromCode("default"));
  });
});
