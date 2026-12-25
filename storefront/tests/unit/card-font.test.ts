import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fontFiles, unquoted } from "@/components/checkout/card/stripe";

// The shop's font for Stripe's frames (#716, D-243), read from the page's stylesheets.

class FontFace {
  constructor(private readonly descriptors: Record<string, string>) {}
  get style() {
    return { getPropertyValue: (name: string) => this.descriptors[name] ?? "" };
  }
}
const face = (family: string, src: string, more: Record<string, string> = {}) =>
  new FontFace({ "font-family": family, src, ...more });
const SHEET = "https://shop.example/_next/static/css/a.css";
const page = (...sheets: { href: string | null; cssRules: unknown }[]) =>
  ({ styleSheets: sheets, baseURI: "https://shop.example/checkout" }) as unknown as Document;

beforeEach(() => vi.stubGlobal("CSSFontFaceRule", FontFace));
afterEach(() => vi.unstubAllGlobals());

describe("fontFiles", () => {
  it("answers the family's files by their full addresses, and no other family's", () => {
    const cssRules = [
      { cssText: "a{}" },
      face("Archivo", 'url("../media/latin.woff2") format("woff2")', {
        "font-weight": "100 900",
        "unicode-range": "U+0-FF",
      }),
      face('"Archivo"', "url(/_next/static/media/ext.woff2)format('woff2')"),
      face('"Archivo Fallback"', 'local("Arial")'),
      face('"JetBrains Mono"', 'url("../media/mono.woff2")'),
    ];
    expect(fontFiles("Archivo", page({ href: SHEET, cssRules }))).toEqual([
      {
        family: "Archivo",
        src: 'url("https://shop.example/_next/static/media/latin.woff2") format("woff2")',
        display: "swap",
        weight: "100 900",
        unicodeRange: "U+0-FF",
      },
      {
        family: "Archivo",
        src: `url("https://shop.example/_next/static/media/ext.woff2")format('woff2')`,
        display: "swap",
      },
    ]);
  });

  it("gives none that is not on https, and passes over a stylesheet it may not read", () => {
    const cssRules = [face("Archivo", 'url("a.woff2")')];
    expect(fontFiles("Archivo", page({ href: "http://localhost:3000/a.css", cssRules }))).toEqual(
      [],
    );
    const closed = {
      href: "https://elsewhere.example/a.css",
      get cssRules(): unknown {
        throw new DOMException("not to be read", "SecurityError");
      },
    };
    expect(fontFiles("Archivo", page(closed, { href: SHEET, cssRules }))).toHaveLength(1);
    expect(fontFiles("Archivo", page())).toEqual([]);
  });

  it("leaves out one face it cannot give, and keeps the others", () => {
    const cssRules = [
      face("Archivo", 'local("Archivo")'),
      face("Archivo", 'url("http://elsewhere.example/a.woff2")'),
      face("Archivo", 'url("b.woff2")'),
    ];
    expect(fontFiles("Archivo", page({ href: SHEET, cssRules })).map((font) => font.src)).toEqual([
      'url("https://shop.example/_next/static/css/b.woff2")',
    ]);
  });

  it("reads the first family of a list, with or without quotes", () => {
    expect(unquoted('Archivo, "Archivo Fallback", sans-serif')).toBe("Archivo");
    expect(unquoted('"JetBrains Mono", monospace')).toBe("JetBrains Mono");
  });
});
