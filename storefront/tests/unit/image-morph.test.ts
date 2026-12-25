import { describe, expect, it } from "vitest";

import {
  IMAGE_MORPH_WINDOW_MS,
  imageMorphName,
  inMorphWindow,
} from "@/components/listing/image-morph";

const CSS_IDENT = /^-?[a-zA-Z_][a-zA-Z0-9_-]*$/;

describe("imageMorphName", () => {
  it("is a CSS ident for any URL key, one per key", () => {
    for (const key of ["linen-wrap-dress", "9-to-5-shirt", "café", "a_b", "a.b", "a b"]) {
      expect(imageMorphName(key)).toMatch(CSS_IDENT);
    }
    expect(imageMorphName("linen-wrap-dress")).toBe("product-image-linen-wrap-dress");
    expect(imageMorphName("a_b")).not.toBe(imageMorphName("a.b"));
    expect(imageMorphName("a_2e_b")).not.toBe(imageMorphName("a.b"));
  });
});

describe("inMorphWindow", () => {
  it("lets in only a page that renders soon after the click", () => {
    expect(inMorphWindow(1000, 1000)).toBe(true);
    expect(inMorphWindow(1000, 1000 + IMAGE_MORPH_WINDOW_MS)).toBe(true);
    expect(inMorphWindow(1000, 1001 + IMAGE_MORPH_WINDOW_MS)).toBe(false);
    expect(inMorphWindow(1000, 999)).toBe(false);
  });

  // Measured on Lighthouse's mobile profile (#593, D-235): a held page rendered 62 to 201 ms after
  // the tap, one still to be fetched after 700 ms or more.
  it("lets in a page a slow phone already holds, not one a slow network still has to send", () => {
    expect(inMorphWindow(1000, 1201)).toBe(true);
    expect(inMorphWindow(1000, 1700)).toBe(false);
  });
});
