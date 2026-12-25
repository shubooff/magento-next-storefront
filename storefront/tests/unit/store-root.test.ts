import { beforeEach, describe, expect, it, vi } from "vitest";

import { StoreConfigError } from "@/lib/store/config";
import { MagentoUnavailable } from "@/lib/magento/magento";
import { storeFromCode } from "@/lib/store/request";
import { storeChrome, storeLocale } from "@/lib/store/root";

const getChromeConfig = vi.hoisted(() => vi.fn());
const unstable_rethrow = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store/server", () => ({ getChromeConfig }));
vi.mock("next/navigation", () => ({ unstable_rethrow }));
vi.mock("next/root-params", () => ({ store: async () => "default" }));

const store = storeFromCode("default");

beforeEach(() => {
  getChromeConfig.mockReset();
  unstable_rethrow.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("storeLocale", () => {
  it("is the store config's locale", async () => {
    getChromeConfig.mockResolvedValue({
      locale: "de-DE",
      currency: "EUR",
      baseCurrency: "EUR",
      name: "Acme",
    });
    await expect(storeLocale(store)).resolves.toBe("de-DE");
  });

  it("falls back to English when Magento could not be read (getChromeConfig gives null)", async () => {
    getChromeConfig.mockResolvedValue(null);
    await expect(storeLocale(store)).resolves.toBe("en");
  });

  it.each([
    ["Magento is unavailable", new MagentoUnavailable("down", { operation: "StoreConfig" })],
    ["the config is invalid", new StoreConfigError("bad currency")],
  ])("falls back to English when %s, and logs", async (_, error) => {
    getChromeConfig.mockRejectedValue(error);
    await expect(storeLocale(store)).resolves.toBe("en");
    expect(console.error).toHaveBeenCalled();
  });

  it("lets Next.js's own errors through", async () => {
    const internal = new Error("NEXT_REDIRECT");
    getChromeConfig.mockRejectedValue(internal);
    unstable_rethrow.mockImplementation((error: unknown) => {
      throw error;
    });
    await expect(storeLocale(store)).rejects.toBe(internal);
  });
});

const seo = {
  defaultTitle: "Acme Outfitters",
  titlePrefix: null,
  titleSuffix: null,
  defaultDescription: "Clothes.",
};

describe("storeChrome", () => {
  it("is the store config's locale, name, title defaults and money format", async () => {
    getChromeConfig.mockResolvedValue({
      locale: "de-DE",
      currency: "EUR",
      baseCurrency: "EUR",
      name: "Acme",
      seo,
    });
    await expect(storeChrome(store)).resolves.toEqual({
      locale: "de-DE",
      name: "Acme",
      seo,
      money: { locale: "de-DE", currency: "EUR" },
    });
  });

  it("falls back to English, no name and no currency when Magento is unavailable", async () => {
    getChromeConfig.mockRejectedValue(new MagentoUnavailable("down", { operation: "StoreConfig" }));
    await expect(storeChrome(store)).resolves.toEqual({
      locale: "en",
      name: null,
      seo: { defaultTitle: null, titlePrefix: null, titleSuffix: null, defaultDescription: null },
      money: null,
    });
  });
});
