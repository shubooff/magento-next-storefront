import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatMoney } from "@/lib/format/money";
import { fetchStoreConfig } from "@/lib/store/operations";
import { storeFromCode } from "@/lib/store/request";

const magento = vi.hoisted(() => vi.fn());
vi.mock("@/lib/magento/magento", () => ({ magento }));

function magentoAnswers(locale: string, currency: string) {
  magento.mockResolvedValueOnce({
    data: {
      storeConfig: {
        locale,
        base_currency_code: currency,
        default_display_currency_code: currency,
      },
    },
    errors: [],
  });
}

beforeEach(() => {
  magento.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

// Spec 03, section 8: the locale and currency come from the store's configuration in Magento.
describe("money strings for two store configurations", () => {
  it("formats for a store with locale en_US and currency USD", async () => {
    magentoAnswers("en_US", "USD");
    const config = await fetchStoreConfig(storeFromCode("default"));
    expect(formatMoney(1234.5, config)).toBe("$1,234.50");
  });

  it("formats for a store with locale de_DE and currency EUR", async () => {
    vi.stubEnv("STORE_CURRENCY", "EUR");
    magentoAnswers("de_DE", "EUR");
    const config = await fetchStoreConfig(storeFromCode("default"));
    expect(formatMoney(1234.5, config)).toBe("1.234,50 €");
  });

  it("asks Magento for the store config by GET for the given store", async () => {
    magentoAnswers("en_US", "USD");
    const store = storeFromCode("default");
    await fetchStoreConfig(store);
    expect(magento).toHaveBeenCalledWith(
      expect.stringContaining("storeConfig"),
      {},
      {
        store,
        method: "GET",
      },
    );
  });
});

describe("a display currency other than STORE_CURRENCY", () => {
  it("fails instead of labelling prices with the wrong symbol", async () => {
    vi.stubEnv("STORE_CURRENCY", "USD");
    magentoAnswers("en_US", "EUR");
    await expect(fetchStoreConfig(storeFromCode("default"))).rejects.toThrow(/STORE_CURRENCY/);
  });
});

describe("formatMoney", () => {
  it.each([
    [0, "en-US", "USD", "$0.00"],
    [-5, "en-US", "USD", "-$5.00"],
    [1234.567, "en-US", "USD", "$1,234.57"],
    [1000, "en-GB", "GBP", "£1,000.00"],
    [1000, "ja-JP", "JPY", "￥1,000"],
  ])("formats %s in %s %s as %s", (amount, locale, currency, expected) => {
    expect(formatMoney(amount, { locale, currency })).toBe(expected);
  });
});
