import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fontFiles, openGroup, unquoted } from "@/components/checkout/card/stripe";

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

describe("openGroup", () => {
  const group = {
    amount: 100,
    appearance: { theme: "stripe", variables: { fontFamily: "system-ui, sans-serif" } },
  };
  const withFont = (src = 'url("a.woff2")') =>
    page({ href: SHEET, cssRules: [face("Archivo", src)] });

  it("gives Stripe the font before the system's, or no font at all", () => {
    const elements = vi.fn();
    openGroup({ elements }, group, "Archivo", withFont());
    expect(elements.mock.calls).toEqual([
      [
        {
          amount: 100,
          fonts: [expect.objectContaining({ family: "Archivo" })],
          appearance: {
            theme: "stripe",
            variables: { fontFamily: '"Archivo", system-ui, sans-serif' },
          },
        },
      ],
    ]);
    elements.mockClear();
    openGroup({ elements }, group, "Archivo", page());
    expect(elements.mock.calls).toEqual([[group]]);
  });

  it("makes the form without the font when Stripe refuses it, or its address cannot be read", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const made = {};
    const elements = vi.fn((options: Record<string, unknown>) => {
      if (options.fonts) throw new Error("IntegrationError: not a font");
      return made;
    });
    const stripe = { elements } as unknown as Parameters<typeof openGroup>[0];
    expect(openGroup(stripe, group, "Archivo", withFont())).toBe(made);
    expect(elements).toHaveBeenLastCalledWith(group);
    elements.mockClear();
    expect(openGroup(stripe, group, "Archivo", withFont('url("https://")'))).toBe(made);
    expect(elements.mock.calls).toEqual([[group]]);
  });
});
