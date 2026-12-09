import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { attachmentDisposition, fileNameOf, sampleHeaders } from "@/lib/downloads/file";
import { fetchSampleFile } from "@/lib/downloads/operations";
import { parseSamplePath, samplePath, sampleUrlPath } from "@/lib/downloads/request";
import { storeFromCode } from "@/lib/store/request";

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

describe("fetchSampleFile", () => {
  const sent: { url: string; headers: Headers }[] = [];
  let answer: () => Response;
  const sample = parseSamplePath("/downloadable/download/sample/sample_id/3/")!;

  beforeEach(() => {
    sent.length = 0;
    vi.stubEnv("MAGENTO_ORIGIN", "http://api.shop.test:8180");
    vi.stubEnv("ORIGIN_SECRET", "a".repeat(64));
    vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
      sent.push({ url: String(url), headers: new Headers(init.headers) });
      return answer();
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("asks for the file uncompressed, in the store's view, with the origin secret", async () => {
    answer = () => new Response("%PDF-1.4", { headers: { "Content-Length": "8" } });
    const file = await fetchSampleFile(storeFromCode("default"), sample);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe(
      "http://api.shop.test:8180/downloadable/download/sample/sample_id/3/?___store=default",
    );
    expect(sent[0]!.headers.get("accept-encoding")).toBe("identity");
    expect(sent[0]!.headers.get("x-origin-secret")).toBe("a".repeat(64));
    expect(file.kind === "file" && file.contentLength).toBe("8");
  });

  it("drops the length of a text sample Magento compressed anyway, so the body is whole", async () => {
    // fetch hands over the decompressed body but keeps the compressed answer's headers.
    answer = () =>
      new Response("<svg xmlns='http://www.w3.org/2000/svg'/>", {
        headers: {
          "Content-Type": "image/svg+xml",
          "Content-Encoding": "gzip",
          "Content-Length": "12",
        },
      });
    const file = await fetchSampleFile(storeFromCode("default"), sample);
    expect(file.kind).toBe("file");
    if (file.kind !== "file") return;
    expect(file.contentLength).toBeNull();
    const headers = sampleHeaders(file);
    expect(headers.get("content-length")).toBeNull();
    expect(headers.get("content-type")).toBe("image/svg+xml");
    expect(await new Response(file.body).text()).toBe("<svg xmlns='http://www.w3.org/2000/svg'/>");
  });

  it("is missing on a redirect and unavailable on a 5xx", async () => {
    answer = () => new Response(null, { status: 302, headers: { Location: "/" } });
    expect((await fetchSampleFile(storeFromCode("default"), sample)).kind).toBe("missing");
    answer = () => new Response("", { status: 503 });
    expect((await fetchSampleFile(storeFromCode("default"), sample)).kind).toBe("unavailable");
  });
});
