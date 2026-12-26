import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { useTranslator } from "@/components/shell/locale-provider";
import { clientMessages, messagesFor, pickClientMessages, translator } from "@/lib/i18n/messages";
import { CLIENT_NAMESPACES, createTranslator } from "@/lib/i18n/translate";
import type { Messages } from "@/lib/i18n/translate";
import { en } from "@/messages/en";
import { renderToStaticMarkup as renderInLocale } from "../support/render";

describe("messagesFor", () => {
  it.each(["en-US", "en-GB", "en", "EN-us"])("picks English for %s", (locale) => {
    expect(messagesFor(locale)).toBe(en);
  });

  it.each(["de-DE", "constructor", "__proto__", "toString-US", ""])(
    "falls back to English for %j",
    (locale) => {
      expect(messagesFor(locale)).toBe(en);
    },
  );
});

describe("the catalogue's language", () => {
  it("is English for a store without a catalogue of its own, on the server and in the browser", () => {
    expect(translator("fr-FR")("catalogue.language")).toBe("en");
    expect(createTranslator(clientMessages("fr-FR"))("catalogue.language")).toBe("en");
  });

  it("is a catalogue's own where there is one", () => {
    const polish = { ...en, catalogue: { language: "pl" } };
    expect(createTranslator(polish, en)("catalogue.language")).toBe("pl");
    expect(createTranslator(pickClientMessages(polish))("catalogue.language")).toBe("pl");
  });
});

describe("translator", () => {
  const t = translator("en-US");

  it("reads a message by its key", () => {
    expect(t("notFound.title")).toBe(en.notFound.title);
    expect(t("unavailable.body")).toBe(en.unavailable.body);
  });

  it("answers the key itself for a key that is not in any catalogue", () => {
    expect(t("notFound.missing" as never)).toBe("notFound.missing");
    expect(t("notFound" as never)).toBe("notFound");
    expect(t("constructor" as never)).toBe("constructor");
  });

  it("fills placeholders, leaving one without a value as written", () => {
    expect(t("header.allIn", { category: "Women" })).toBe("All Women");
    expect(t("header.cartCountOther", { count: 3 })).toBe("Cart, 3 items");
    expect(t("header.allIn")).toBe("All {category}");
    expect(t("header.allIn", { other: "x" })).toBe("All {category}");
  });

  it("inserts a value literally, replacement patterns included", () => {
    expect(t("header.allIn", { category: "$& $1 {category}" })).toBe("All $& $1 {category}");
  });
});

describe("createTranslator", () => {
  it("falls back to the fallback's message, then to the key", () => {
    const partial = { ...en, header: { ...en.header, home: "Start" } } as Messages;
    const withoutHeader = { ...en, header: {} } as unknown as Messages;
    expect(createTranslator(partial, en)("header.home")).toBe("Start");
    expect(createTranslator(withoutHeader, en)("header.home")).toBe(en.header.home);
    expect(createTranslator(withoutHeader)("header.home")).toBe("header.home");
  });
});

describe("clientMessages", () => {
  it("holds the client namespaces of the store's catalogue, and nothing else", () => {
    const messages = clientMessages("en-US");
    expect(Object.keys(messages).sort()).toEqual([...CLIENT_NAMESPACES].sort());
    for (const namespace of CLIENT_NAMESPACES) expect(messages[namespace]).toBe(en[namespace]);
    expect(messages).not.toHaveProperty("editor");
    expect(messages).not.toHaveProperty("blocks");
  });

  it("fills a catalogue's missing messages and namespaces in from English", () => {
    const partial = {
      header: { home: "Start" },
      product: { buy: "Kaufen" },
      editor: { title: "Visueller Editor" },
    } as unknown as Messages;
    const messages = pickClientMessages(partial);
    expect(messages.header.home).toBe("Start");
    expect(messages.header.navigation).toBe(en.header.navigation);
    expect(messages.product.buy).toBe("Kaufen");
    expect(messages.product.sku).toBe(en.product.sku);
    expect(messages.cart).toEqual(en.cart);
    expect(Object.keys(messages).sort()).toEqual([...CLIENT_NAMESPACES].sort());
  });

  it("is what useTranslator() reads inside the root layout's provider", () => {
    function Probe() {
      const t = useTranslator();
      return createElement("p", null, t("header.allIn", { category: "Women" }));
    }
    expect(renderInLocale(createElement(Probe))).toBe("<p>All Women</p>");
  });

  it("is required: useTranslator() outside a provider throws instead of guessing a language", () => {
    function Probe() {
      return createElement("p", null, useTranslator()("header.home"));
    }
    expect(() => renderToStaticMarkup(createElement(Probe))).toThrow(/LocaleProvider/);
  });
});
