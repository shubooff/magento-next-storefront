import { describe, expect, it } from "vitest";

import { bcp47Locale, StoreConfigError, toStoreConfig } from "@/lib/store/config";

describe("bcp47Locale", () => {
  it.each([
    ["en_US", "en-US"],
    ["de_DE", "de-DE"],
    ["ka_GE", "ka-GE"],
    ["sr_Latn_RS", "sr-Latn-RS"],
    ["zh_Hans_CN", "zh-Hans-CN"],
  ])("turns %s into %s", (magento, bcp47) => {
    expect(bcp47Locale(magento)).toBe(bcp47);
  });

  it.each(["", "en US", "en-US", "e", "en_US;", "toolongsubtag_US"])("rejects %j", (value) => {
    expect(bcp47Locale(value)).toBeNull();
  });
});

describe("toStoreConfig", () => {
  const good = {
    locale: "en_US",
    base_currency_code: "USD",
    default_display_currency_code: "EUR",
    logo_alt: null,
    store_name: "Default Store View",
    default_title: "Magento Commerce",
    default_description: null,
    title_prefix: null,
    title_suffix: null,
    cms_home_page: "home",
  };

  it("maps Magento's answer, showing prices in the display currency", () => {
    expect(toStoreConfig({ storeConfig: good }, "EUR")).toEqual({
      locale: "en-US",
      currency: "EUR",
      baseCurrency: "USD",
      name: "Default Store View",
      homePage: "home",
      seo: {
        defaultTitle: "Magento Commerce",
        titlePrefix: null,
        titleSuffix: null,
        defaultDescription: null,
      },
    });
  });

  it("keeps Magento's title and description defaults, blank ones as null", () => {
    const seo = toStoreConfig(
      {
        storeConfig: {
          ...good,
          default_title: " ",
          default_description: " Shoes and bags. ",
          title_prefix: "Acme |",
          title_suffix: "",
        },
      },
      "EUR",
    ).seo;
    expect(seo).toEqual({
      defaultTitle: null,
      titlePrefix: "Acme |",
      titleSuffix: null,
      defaultDescription: "Shoes and bags.",
    });
  });

  it.each([
    [" home ", "home"],
    // Two pages share the identifier: Magento saves `<identifier>|<page id>`.
    ["home|2", "home"],
    ["sale|summer|14", "sale|summer"],
    ["", null],
    [null, null],
  ])("reads the home page's identifier from %j", (cms_home_page, homePage) => {
    expect(toStoreConfig({ storeConfig: { ...good, cms_home_page } }, "EUR").homePage).toBe(
      homePage,
    );
  });

  it.each([
    [{ logo_alt: "Acme Outfitters", store_name: "English" }, "Acme Outfitters"],
    [{ logo_alt: "  ", store_name: " English " }, "English"],
    [{ logo_alt: null, store_name: null }, null],
  ])("names the shop from %j", (names, name) => {
    expect(toStoreConfig({ storeConfig: { ...good, ...names } }, "EUR").name).toBe(name);
  });

  it.each([
    [{ storeConfig: null }, /no storeConfig/],
    [{ storeConfig: { ...good, locale: null } }, /locale/],
    [{ storeConfig: { ...good, locale: "nonsense!" } }, /locale/],
    [{ storeConfig: { ...good, default_display_currency_code: null } }, /display currency/],
    [{ storeConfig: { ...good, default_display_currency_code: "usd" } }, /display currency/],
    [{ storeConfig: { ...good, base_currency_code: "" } }, /base currency/],
    [{ storeConfig: { ...good, default_display_currency_code: "USD" } }, /not STORE_CURRENCY EUR/],
  ])("throws StoreConfigError for %j", (result, message) => {
    expect(() => toStoreConfig(result, "EUR")).toThrow(StoreConfigError);
    expect(() => toStoreConfig(result, "EUR")).toThrow(message);
  });
});
