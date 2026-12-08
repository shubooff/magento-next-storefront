import { describe, expect, it } from "vitest";

import { attachmentDisposition, fileNameOf, sampleHeaders } from "@/lib/downloads/file";
import { parseSamplePath, samplePath, sampleUrlPath } from "@/lib/downloads/request";

// Magento's sample files through the storefront (D-145).

describe("parseSamplePath", () => {
  it("reads a product's sample and a link's sample, with or without the trailing slash", () => {
    expect(parseSamplePath("/downloadable/download/sample/sample_id/1/")).toEqual({
      kind: "sample",
      id: 1,
    });
    expect(parseSamplePath("/downloadable/download/linkSample/link_id/42")).toEqual({
      kind: "linkSample",
      id: 42,
    });
  });

  it("refuses a purchased link, another shape, a zero, a leading zero and an ID out of range", () => {
    for (const path of [
      "/downloadable/download/link/id/abc123/",
      "/downloadable/download/sample/sample_id/",
      "/downloadable/download/sample/sample_id/0/",
      "/downloadable/download/sample/sample_id/01/",
      "/downloadable/download/sample/sample_id/4294967296/",
      "/downloadable/download/sample/link_id/1/",
      "/downloadable/download/linksample/link_id/1/",
      "/downloadable/download/sample/sample_id/1/extra/",
      "/downloadable/download/sample/sample_id/1/?x=1",
    ]) {
      expect(parseSamplePath(path)).toBeNull();
    }
  });

  it("writes the path back as Magento builds it", () => {
    expect(samplePath({ kind: "sample", id: 3 })).toBe(
      "/downloadable/download/sample/sample_id/3/",
    );
    expect(samplePath({ kind: "linkSample", id: 5 })).toBe(
      "/downloadable/download/linkSample/link_id/5/",
    );
  });
});

describe("sampleUrlPath", () => {
  it("keeps the path of Magento's sample URL, on whichever host", () => {
    expect(sampleUrlPath("http://shop.test:3000/downloadable/download/sample/sample_id/1/")).toBe(
      "/downloadable/download/sample/sample_id/1/",
    );
    expect(sampleUrlPath("https://shop.example/downloadable/download/linkSample/link_id/7")).toBe(
      "/downloadable/download/linkSample/link_id/7/",
    );
  });

  it("is null for no URL, a URL that is not a sample's and one it cannot read", () => {
    for (const url of [null, undefined, "", "https://cdn.example/file.pdf", "http://[bad"]) {
      expect(sampleUrlPath(url)).toBeNull();
    }
  });
});

describe("the file's headers", () => {
  it("reads Magento's file name, quoted, unquoted or encoded, without a path", () => {
    expect(fileNameOf("attachment; filename=Fabric guide.pdf")).toBe("Fabric guide.pdf");
    expect(fileNameOf('inline; filename="preview.pdf"')).toBe("preview.pdf");
    expect(fileNameOf("attachment; filename*=UTF-8''Gr%C3%B6%C3%9Fe.pdf")).toBe("Größe.pdf");
    expect(fileNameOf("attachment; filename=../../etc/passwd")).toBe("passwd");
    expect(fileNameOf(null)).toBeNull();
    expect(fileNameOf("inline")).toBeNull();
  });

  it("always sends an attachment, the name in ASCII and in UTF-8", () => {
    expect(attachmentDisposition("inline; filename=Größe.pdf")).toBe(
      `attachment; filename="Gr__e.pdf"; filename*=UTF-8''Gr%C3%B6%C3%9Fe.pdf`,
    );
    expect(attachmentDisposition(null)).toBe("attachment");
  });

  it("keeps Magento's type and length, never sniffed, and cacheable for everyone", () => {
    const headers = sampleHeaders({
      contentType: "application/pdf",
      contentLength: "1234",
      contentDisposition: "inline; filename=a.pdf",
    });
    expect(Object.fromEntries(headers)).toEqual({
      "cache-control": "public, max-age=3600",
      "content-disposition": `attachment; filename="a.pdf"; filename*=UTF-8''a.pdf`,
      "content-length": "1234",
      "content-type": "application/pdf",
      "x-content-type-options": "nosniff",
    });
    expect(
      sampleHeaders({
        contentType: "text/plain",
        contentLength: "x",
        contentDisposition: null,
      }).has("content-length"),
    ).toBe(false);
  });
});
