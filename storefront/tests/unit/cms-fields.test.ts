import { describe, expect, it } from "vitest";

import {
  categoryRefsSchema,
  cmsImageSrc,
  imageSchema,
  linkSchema,
  MAX_UPLOAD_BYTES,
  productRefsSchema,
} from "@/blocks/fields/schema";
import {
  categoryDetail,
  categoryRefsOf,
  toCategoryRef,
} from "@/components/editor/fields/category-picker";
import { uploadProblem, imageOf } from "@/components/editor/fields/image-field";
import { linkOf } from "@/components/editor/fields/link-field";
import { productRefsOf, toProductRef } from "@/components/editor/fields/product-picker";
import { move } from "@/components/editor/fields/reference-list";
import { videoUploadProblem } from "@/components/editor/fields/video-field";
import { imageUrl } from "@/lib/image/url";

// The stored values of the editor's custom fields (spec 04, sections 4.3 and 4.5): references only,
// strict, and the helpers the fields use to read and write them.

const product = (sku: string, id = 1) => ({ sku, id, name: `Product ${sku}` });

describe("productRefsSchema", () => {
  it("accepts up to 48 distinct references", () => {
    const refs = Array.from({ length: 48 }, (_, i) => product(`S${i}`, i + 1));
    expect(productRefsSchema.safeParse(refs).success).toBe(true);
    expect(productRefsSchema.safeParse([...refs, product("S48", 49)]).success).toBe(false);
  });

  it("refuses a copied price or stock, a repeated SKU, and a reference without its ID", () => {
    expect(productRefsSchema.safeParse([{ ...product("A"), price: 25 }]).success).toBe(false);
    expect(productRefsSchema.safeParse([{ ...product("A"), stock: 3 }]).success).toBe(false);
    expect(productRefsSchema.safeParse([product("A"), product("A", 2)]).success).toBe(false);
    expect(productRefsSchema.safeParse([{ sku: "A", name: "A" }]).success).toBe(false);
    expect(productRefsSchema.safeParse([{ ...product("A"), id: 0 }]).success).toBe(false);
  });
});

describe("categoryRefsSchema", () => {
  it("stores uid, id, name and url_path, each category once", () => {
    const dresses = { uid: "Mw==", id: 3, name: "Dresses", url_path: "women/dresses" };
    expect(categoryRefsSchema.safeParse([dresses]).success).toBe(true);
    expect(categoryRefsSchema.safeParse([dresses, dresses]).success).toBe(false);
    expect(categoryRefsSchema.safeParse([{ ...dresses, image: "x" }]).success).toBe(false);
  });
});

describe("linkSchema", () => {
  it("accepts each kind by reference", () => {
    for (const link of [
      { kind: "product", sku: "A", id: 1, name: "A" },
      { kind: "category", uid: "Mw==", id: 3, name: "Dresses", url_path: "women/dresses" },
      { kind: "cms", id: 7, identifier: "about-us", title: "About us" },
      { kind: "url", url: "/sale" },
      { kind: "url", url: "https://example.com/a?b=c#d" },
      { kind: "url", url: "mailto:shop@example.com" },
      { kind: "url", url: "tel:+995555000000" },
    ]) {
      expect(linkSchema.safeParse(link).success, JSON.stringify(link)).toBe(true);
    }
  });

  it("refuses script, data and protocol-relative URLs, spaces and control characters", () => {
    for (const url of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:text/html,x",
      "//evil.test/x",
      "/\\evil.test",
      "/\\/evil.test",
      "evil.test",
      "/a b",
      "/a\u0000",
      "https://",
      "",
    ]) {
      expect(linkSchema.safeParse({ kind: "url", url }).success, JSON.stringify(url)).toBe(false);
    }
    expect(linkSchema.safeParse({ kind: "page", url: "/x" }).success).toBe(false);
    expect(linkSchema.safeParse({ kind: "url", url: "/x", label: "x" }).success).toBe(false);
  });
});

describe("imageSchema", () => {
  const image = {
    path: "wysiwyg/storefront/ab/hero-0123456789abcdef.webp",
    width: 1600,
    height: 900,
    alt: "",
  };

  it("accepts an upload's path with its size and an empty or written alt", () => {
    expect(imageSchema.safeParse(image).success).toBe(true);
    expect(imageSchema.safeParse({ ...image, alt: "A linen dress" }).success).toBe(true);
  });

  it("refuses any other folder, a parent step, another type, or an outside URL", () => {
    for (const path of [
      "catalog/product/a.jpg",
      "wysiwyg/storefront/../../app/etc/env.php",
      "wysiwyg/storefront/ab/../x.png",
      "wysiwyg/storefront/ab/x.svg",
      "https://evil.test/x.png",
      "/wysiwyg/storefront/ab/x.png",
    ]) {
      expect(imageSchema.safeParse({ ...image, path }).success, path).toBe(false);
    }
    expect(imageSchema.safeParse({ ...image, width: 0 }).success).toBe(false);
    expect(imageSchema.safeParse({ ...image, url: "x" }).success).toBe(false);
  });

  it("makes a media URL that the resizer accepts", () => {
    const src = cmsImageSrc("http://api.shop.test:8180/", image.path);
    expect(src).toBe(`http://api.shop.test:8180/media/${image.path}`);
    expect(imageUrl(src, 600)).toBe(`http://api.shop.test:8180/img/640/${image.path}`);
  });
});

describe("the fields' helpers", () => {
  it("keep only well-formed references from a loaded tree, once each", () => {
    expect(productRefsOf(undefined)).toEqual([]);
    expect(
      productRefsOf([product("A"), { sku: "B" }, product("A", 2), "x", product("C", 3)]),
    ).toEqual([product("A"), product("C", 3)]);
    expect(categoryRefsOf({})).toEqual([]);
    expect(linkOf({ kind: "url", url: "javascript:x" })).toBeNull();
    expect(imageOf(null)).toBeNull();
  });

  it("store a picked result as its reference only", () => {
    expect(toProductRef({ sku: "A", id: 1, name: "A", imageUrl: "http://m/a.jpg" })).toEqual({
      sku: "A",
      id: 1,
      name: "A",
    });
    const dresses = { uid: "Mw==", id: 3, name: "Dresses", urlPath: "w/d", path: ["Women"] };
    expect(toCategoryRef(dresses)).toEqual({
      uid: "Mw==",
      id: 3,
      name: "Dresses",
      url_path: "w/d",
    });
    expect(categoryDetail(dresses)).toBe("Women › /w/d");
  });

  it("move a row", () => {
    expect(move(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(move(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });

  it("refuse a file of 3.5 MB or more, or another type, before it is sent", () => {
    expect(uploadProblem({ size: MAX_UPLOAD_BYTES - 1, type: "image/png" })).toBeNull();
    expect(uploadProblem({ size: MAX_UPLOAD_BYTES, type: "image/png" })).toBe(
      "This image is 3.5 MB. Images must be smaller than 3.5 MB.",
    );
    expect(uploadProblem({ size: 5 * 1024 * 1024 + 300_000, type: "image/jpeg" })).toBe(
      "This image is 5.2 MB. Images must be smaller than 3.5 MB.",
    );
    expect(uploadProblem({ size: 10, type: "image/svg+xml" })).toBe(
      "Use a JPEG, PNG, GIF or WebP image.",
    );
  });

  // #399: both fields round a size down, so it is never shown as more than it is, and a file over the
  // limit (a whole tenth of a megabyte) never reads as under it; the server's refusal shows the same
  // message.
  it("show a size just under the next tenth rounded down, in both upload fields", () => {
    const size = Math.round(3.96 * 1024 * 1024);
    expect(uploadProblem({ size, type: "image/webp" })).toBe(
      "This image is 3.9 MB. Images must be smaller than 3.5 MB.",
    );
    expect(videoUploadProblem({ size, type: "video/mp4" })).toBe(
      "This video is 3.9 MB. Videos must be smaller than 3.5 MB.",
    );
    expect(videoUploadProblem({ size: MAX_UPLOAD_BYTES - 1, type: "video/webm" })).toBeNull();
    expect(videoUploadProblem({ size: MAX_UPLOAD_BYTES, type: "video/webm" })).toBe(
      "This video is 3.5 MB. Videos must be smaller than 3.5 MB.",
    );
  });
});
