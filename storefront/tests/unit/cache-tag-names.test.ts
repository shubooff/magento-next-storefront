import { describe, expect, it } from "vitest";

import {
  categoryListingTag,
  categoryTag,
  cmsBlockIdentifierTag,
  cmsBlockIdTag,
  cmsPageTag,
  configTag,
  entityIdFromUid,
  isValidTag,
  MAX_TAG_BYTES,
  navTag,
  normaliseTagValue,
  productTag,
  skuTag,
} from "@/lib/cache/tag-names";

describe("entityIdFromUid", () => {
  it.each([
    ["NDI=", 42],
    ["MQ==", 1],
    ["MTIzNDU2", 123456],
  ])("decodes %s to %i", (uid, id) => {
    expect(entityIdFromUid(uid)).toBe(id);
  });

  it.each([
    ["", "empty"],
    ["MA==", "zero"],
    ["MDQy", "a leading zero (042)"],
    ["LTE=", "a negative number (-1)"],
    ["Y29uZmlndXJhYmxlLzkzLzUz", "a non-numeric uid (configurable/93/53)"],
    ["NDI", "missing padding"],
    ["N@I=", "not base64"],
    ["OTk5OTk5OTk5OTk5OTk5OTk5", "beyond a safe integer"],
  ])("returns null for %s (%s)", (uid) => {
    expect(entityIdFromUid(uid)).toBeNull();
  });
});

describe("entity tag builders", () => {
  it("build Magento's tag names", () => {
    expect(productTag(42)).toBe("cat_p_42");
    expect(categoryTag(7)).toBe("cat_c_7");
    expect(categoryListingTag(7)).toBe("cat_c_p_7");
    expect(cmsPageTag(3)).toBe("cms_p_3");
    expect(cmsBlockIdTag(5)).toBe("cms_b_5");
  });

  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])("reject the ID %s", (id) => {
    expect(productTag(id)).toBeNull();
    expect(categoryTag(id)).toBeNull();
    expect(categoryListingTag(id)).toBeNull();
    expect(cmsPageTag(id)).toBeNull();
    expect(cmsBlockIdTag(id)).toBeNull();
  });
});

describe("string tag builders", () => {
  it("build the tags", () => {
    expect(skuTag("SH-123")).toBe("sku:sh-123");
    expect(cmsBlockIdentifierTag("footer-links")).toBe("cms_b_footer-links");
    expect(configTag("default")).toBe("config:default");
    expect(navTag("default")).toBe("nav:default");
  });

  it("trim and lower-case SKUs and block identifiers as Magento matches them", () => {
    expect(skuTag(" SH-123\t")).toBe("sku:sh-123");
    expect(skuTag("sh-123")).toBe(skuTag("SH-123"));
    expect(cmsBlockIdentifierTag("Footer-Links ")).toBe("cms_b_footer-links");
    expect(normaliseTagValue("\u00a0Ä")).toBe("\u00a0ä");
  });

  it("return null for a value that cannot be a tag", () => {
    expect(skuTag("   ")).toBeNull();
    expect(skuTag("")).toBeNull();
    expect(skuTag("A,B")).toBeNull();
    expect(skuTag("x".repeat(MAX_TAG_BYTES))).toBeNull();
    expect(cmsBlockIdentifierTag("")).toBeNull();
    expect(cmsBlockIdentifierTag("a,b")).toBeNull();
    expect(configTag("")).toBeNull();
    expect(navTag("")).toBeNull();
  });

  it("count the limit in UTF-8 bytes", () => {
    const fits = "x".repeat(MAX_TAG_BYTES - "sku:".length);
    expect(skuTag(fits)).toBe(`sku:${fits}`);
    // "ü" is two bytes in UTF-8.
    expect(skuTag("ü".repeat(126))).toBe(`sku:${"ü".repeat(126)}`);
    expect(skuTag("ü".repeat(127))).toBeNull();
  });
});

describe("isValidTag", () => {
  it("accepts up to 256 bytes without a comma", () => {
    expect(isValidTag("magento:all")).toBe(true);
    expect(isValidTag("x".repeat(256))).toBe(true);
    expect(isValidTag("x".repeat(257))).toBe(false);
    expect(isValidTag("a,b")).toBe(false);
    expect(isValidTag("")).toBe(false);
  });
});
