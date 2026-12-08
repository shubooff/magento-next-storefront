import { describe, expect, it, vi } from "vitest";

import { imageSize, MORE } from "@/lib/html/image-size";
import { IMAGE_SIZES } from "@/lib/image/sizes";
import { MeasureFailed, measureImage } from "@/lib/html/measure";
import {
  MAX_MEASURED_IMAGES,
  MEASURE_DEADLINE_MS,
  sanitizeMagentoHtml,
  sanitizeMagentoHtmlWithSizes,
  type MagentoHtmlOptions,
} from "@/lib/html/sanitize";
import { SIZED_IMAGES } from "@/lib/html/sanitized-html";

// #335: an <img> from Magento's HTML without a width and height gets its file's size, read from the
// file's header when the HTML is cached, so the browser reserves its box before it loads.

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be16 = (n: number) => [(n >>> 8) & 255, n & 255];
const le16 = (n: number) => [n & 255, (n >>> 8) & 255];
const le24 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255];
const le32 = (n: number) => [...le16(n & 0xffff), ...le16(n >>> 16)];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const bytes = (...parts: number[][]) => new Uint8Array(parts.flat());

const png = (width: number, height: number) =>
  bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    be32(13),
    text("IHDR"),
    be32(width),
    be32(height),
    [8, 2, 0, 0, 0],
  );

/** A JPEG: SOI, an APP0, an optional APP1 with an EXIF orientation (and padding), an SOF0, an SOS. */
function jpeg(width: number, height: number, orientation?: number, padding = 0) {
  const app0 = [0xff, 0xe0, ...be16(16), ...text("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  let exif: number[] = [];
  if (orientation) {
    // "Exif\0\0", a little-endian TIFF header, IFD0 with one entry: 0x0112, SHORT, count 1.
    const tiff = [
      ...text("II"),
      ...le16(42),
      ...le32(8),
      ...le16(1),
      ...le16(0x0112),
      ...le16(3),
      ...le32(1),
      ...le16(orientation),
      0,
      0,
      ...le32(0),
    ];
    const body = [...text("Exif\0\0"), ...tiff, ...Array.from({ length: padding }, () => 0)];
    exif = [0xff, 0xe1, ...be16(body.length + 2), ...body];
  }
  const sof = [0xff, 0xc0, ...be16(17), 8, ...be16(height), ...be16(width), 3];
  return bytes([0xff, 0xd8], app0, exif, sof, [1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xda]);
}

const riff = (chunk: string, payload: number[]) =>
  bytes(
    text("RIFF"),
    le32(4 + 8 + payload.length),
    text("WEBP"),
    text(chunk),
    le32(payload.length),
    payload,
  );

describe("imageSize", () => {
  it("reads PNG, GIF and the three WebP forms", () => {
    expect(imageSize(png(1200, 1500))).toEqual({ width: 1200, height: 1500 });
    expect(imageSize(bytes(text("GIF89a"), le16(320), le16(200), [0, 0, 0]))).toEqual({
      width: 320,
      height: 200,
    });
    // VP8: the frame tag (3 bytes), the start code, 14-bit width and height.
    expect(
      imageSize(riff("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(640), ...le16(480)])),
    ).toEqual({ width: 640, height: 480 });
    // VP8L: the signature, then width - 1 and height - 1 in 14 bits each.
    const bits = (800 - 1) | ((600 - 1) << 14);
    expect(imageSize(riff("VP8L", [0x2f, ...le32(bits), 0, 0, 0, 0, 0]))).toEqual({
      width: 800,
      height: 600,
    });
    // VP8X: flags and reserved (4 bytes), then the canvas's width - 1 and height - 1 in 24 bits each.
    expect(imageSize(riff("VP8X", [0, 0, 0, 0, ...le24(1919), ...le24(1079)]))).toEqual({
      width: 1920,
      height: 1080,
    });
  });

  it("reads a JPEG's frame header past its metadata, swapping the sides of a rotated one", () => {
    expect(imageSize(jpeg(1600, 900))).toEqual({ width: 1600, height: 900 });
    expect(imageSize(jpeg(1600, 900, 1))).toEqual({ width: 1600, height: 900 });
    expect(imageSize(jpeg(1600, 900, 6))).toEqual({ width: 900, height: 1600 });
    expect(imageSize(jpeg(1600, 900, 8, 4000))).toEqual({ width: 900, height: 1600 });
  });

  it("does not read AVIF: its primary image's size is not the first extents box", () => {
    const ftyp = [...be32(20), ...text("ftypavif"), ...be32(0), ...text("mif1")];
    const ispe = [...be32(20), ...text("ispe"), ...be32(0), ...be32(1024), ...be32(768)];
    expect(imageSize(bytes(ftyp, ispe))).toBeUndefined();
  });

  it("asks for more bytes when the header is cut, and gives up on what it cannot read", () => {
    expect(imageSize(png(10, 10).subarray(0, 20))).toBe(MORE);
    expect(imageSize(jpeg(1600, 900, 6, 4000).subarray(0, 300))).toBe(MORE);
    expect(imageSize(bytes(text("<svg xmlns='http://www.w3.org/2000/svg'>")))).toBeUndefined();
    expect(imageSize(png(0, 10))).toBeUndefined();
  });
});

/** A fetch answering with `body` in chunks of `chunk` bytes, recording what was asked and read. */
function fakeFetch(body: Uint8Array, { status = 206, chunk = 64 } = {}) {
  const read = { bytes: 0, cancelled: false };
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    let at = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (at >= body.length) return controller.close();
        const next = body.subarray(at, at + chunk);
        at += next.length;
        read.bytes = at;
        controller.enqueue(next);
      },
      cancel() {
        read.cancelled = true;
      },
    });
    return new Response(stream, { status });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, read, calls };
}

describe("measureImage", () => {
  it("asks for a range, stops reading once the header is complete and cancels the rest", async () => {
    const file = new Uint8Array(1_000_000);
    file.set(png(1200, 1500));
    const fake = fakeFetch(file);
    await expect(
      measureImage("https://m.test/media/a.png", { fetch: fake.fetch }),
    ).resolves.toEqual({ width: 1200, height: 1500 });
    expect(new Headers(fake.calls[0]!.init?.headers).get("range")).toBe("bytes=0-262143");
    expect(fake.calls[0]!.init?.redirect).toBe("manual");
    // One chunk, and at most the one the stream reads ahead, of the 1 MB file.
    expect(fake.read.bytes).toBeLessThanOrEqual(128);
    expect(fake.read.cancelled).toBe(true);
  });

  it("reads on through a JPEG's metadata, and takes a full answer (200) too", async () => {
    const fake = fakeFetch(jpeg(1600, 900, 6, 3000), { status: 200, chunk: 1000 });
    await expect(
      measureImage("https://m.test/media/a.jpg", { fetch: fake.fetch }),
    ).resolves.toEqual({ width: 900, height: 1600 });
  });

  it("answers null when the file has no size to read: a client error, a redirect, a long header, another format", async () => {
    const url = "https://m.test/media/a.jpg";
    expect(
      await measureImage(url, { fetch: fakeFetch(png(1, 1), { status: 404 }).fetch }),
    ).toBeNull();
    expect(
      await measureImage(url, { fetch: fakeFetch(png(1, 1), { status: 301 }).fetch }),
    ).toBeNull();
    const long = fakeFetch(jpeg(1600, 900, 6, 3000));
    expect(await measureImage(url, { fetch: long.fetch, maxBytes: 1024 })).toBeNull();
    expect(long.read.bytes).toBeLessThanOrEqual(1024 + 64);
    const svg = fakeFetch(bytes(text("<svg xmlns='http://www.w3.org/2000/svg'></svg>")));
    expect(await measureImage(url, { fetch: svg.fetch })).toBeNull();
  });

  it("throws MeasureFailed when it cannot tell now: a server error, no answer, a timeout, the caller's deadline", async () => {
    const url = "https://m.test/media/a.jpg";
    const serverError = fakeFetch(png(1, 1), { status: 503 }).fetch;
    await expect(measureImage(url, { fetch: serverError })).rejects.toBeInstanceOf(MeasureFailed);
    const throwing = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(measureImage(url, { fetch: throwing })).rejects.toBeInstanceOf(MeasureFailed);
    const hanging = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) =>
          init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)),
        ),
    ) as unknown as typeof fetch;
    await expect(measureImage(url, { fetch: hanging, timeoutMs: 20 })).rejects.toBeInstanceOf(
      MeasureFailed,
    );
    const deadline = new AbortController();
    const pending = measureImage(url, { fetch: hanging, signal: deadline.signal });
    deadline.abort();
    await expect(pending).rejects.toBeInstanceOf(MeasureFailed);
  });
});

describe("sanitizeMagentoHtmlWithSizes", () => {
  const MEDIA = "https://m.test/media/";
  const base: MagentoHtmlOptions = {
    mediaOrigin: "https://m.test",
    siteOrigins: ["https://shop.test"],
    images: {
      loader: ({ src, width }) => src.replace("/media/", `/img/${width}/`),
      widths: [640, 1280],
      quality: 75,
      sizes: "100vw",
    },
  };
  const sizes: Record<string, { width: number; height: number } | null> = {
    [`${MEDIA}a.png`]: { width: 1200, height: 1500 },
    [`${MEDIA}b.png`]: { width: 800, height: 400 },
  };
  const measureFrom = () => vi.fn(async (url: string) => sizes[url] ?? null);

  it("gives an image without a size its file's ratio and the fill marker, keeping srcset and sizes", async () => {
    const measure = measureFrom();
    const html =
      `<figure><img src="${MEDIA}a.png" alt=""></figure>` +
      `<img src="{{media url=b.png}}"><img src="${MEDIA}a.png">`;
    const sized = await sanitizeMagentoHtmlWithSizes(html, { ...base, measure });
    expect(sized.complete).toBe(true);
    expect(measure.mock.calls.map(([url]) => url)).toEqual([`${MEDIA}a.png`, `${MEDIA}b.png`]);
    expect(sized.html.match(/width="1200" height="1500" data-fill /g)).toHaveLength(2);
    expect(sized.html).toContain('width="800" height="400" data-fill />');
    // The same HTML as without sizes, but for those attributes: srcset and sizes are unchanged.
    expect(sized.html.replace(/ width="\d+" height="\d+" data-fill/g, "")).toBe(
      sanitizeMagentoHtml(html, base),
    );
  });

  it("completes a size the HTML gives half of, without the marker, and measures nothing that has both", async () => {
    const measure = measureFrom();
    const html =
      `<img src="${MEDIA}a.png" width="600"><img src="${MEDIA}b.png" height="100">` +
      `<img src="${MEDIA}b.png" width="10" height="10">`;
    const sized = await sanitizeMagentoHtmlWithSizes(html, { ...base, measure });
    expect(sized.html).toContain('width="600" height="750" />');
    expect(sized.html).toContain('width="200" height="100" />');
    expect(sized.html).toContain('width="10" height="10" />');
    expect(sized.html).not.toContain("data-fill");
    expect(measure).toHaveBeenCalledTimes(2);
  });

  it("keeps a Magento data-fill out: only the sanitiser sets the marker", async () => {
    const sized = await sanitizeMagentoHtmlWithSizes(`<img src="${MEDIA}c.png" data-fill="">`, {
      ...base,
      measure: async () => null,
    });
    expect(sized).toEqual({ html: expect.not.stringContaining("data-fill"), complete: true });
  });

  it("leaves an image with no readable size unsized and complete; one whose read failed unsized, incomplete and logged", async () => {
    const asked: string[] = [];
    const html =
      `<img src="${MEDIA}c.png"><img src="https://elsewhere.test/media/a.png">` +
      `<img src="data:image/png;base64,AAAA">`;
    const unreadable = await sanitizeMagentoHtmlWithSizes(html, {
      ...base,
      measure: async (url) => {
        asked.push(url);
        return null;
      },
    });
    expect(unreadable.complete).toBe(true);
    expect(unreadable.html).not.toMatch(/width=|height=/);
    expect(asked).toEqual([`${MEDIA}c.png`]);

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = await sanitizeMagentoHtmlWithSizes(
      `<img src="${MEDIA}a.png"><img src="${MEDIA}b.png">`,
      {
        ...base,
        measure: async (url) => {
          if (url.endsWith("a.png")) throw new MeasureFailed("down");
          return sizes[url] ?? null;
        },
      },
    );
    expect(failing.complete).toBe(false);
    expect(failing.html).toContain('width="800" height="400"');
    expect(failing.html).not.toContain('width="1200"');
    expect(log).toHaveBeenCalledWith(expect.stringContaining("could not be measured"), {
      failed: 1,
      of: 2,
      first: `${MEDIA}a.png`,
    });
    log.mockRestore();
  });

  it(`ends every read of one HTML at one deadline (${MEASURE_DEADLINE_MS} ms): what is left is unsized and incomplete`, async () => {
    vi.useFakeTimers();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const signals: AbortSignal[] = [];
      const html = Array.from({ length: 8 }, (_, i) => `<img src="${MEDIA}${i}.png">`).join("");
      const pending = sanitizeMagentoHtmlWithSizes(html, {
        ...base,
        measure: (url, signal) => {
          signals.push(signal);
          // The first image answers at once; the others hang until the deadline aborts them.
          if (url.endsWith("/0.png")) return Promise.resolve({ width: 4, height: 3 });
          return new Promise((_resolve, reject) =>
            signal.addEventListener("abort", () => reject(new MeasureFailed("deadline"))),
          );
        },
      });
      await vi.advanceTimersByTimeAsync(MEASURE_DEADLINE_MS);
      const sized = await pending;
      expect(sized.complete).toBe(false);
      expect(sized.html.match(/width="4" height="3"/g)).toHaveLength(1);
      expect(new Set(signals).size).toBe(1);
      expect(signals[0]!.aborted).toBe(true);
    } finally {
      log.mockRestore();
      vi.useRealTimers();
    }
  });

  it(`measures at most ${MAX_MEASURED_IMAGES} images of one HTML`, async () => {
    const measure = vi.fn(async () => ({ width: 4, height: 3 }));
    const html = Array.from(
      { length: MAX_MEASURED_IMAGES + 5 },
      (_, i) => `<img src="${MEDIA}${i}.png">`,
    ).join("");
    const sized = await sanitizeMagentoHtmlWithSizes(html, { ...base, measure });
    expect(measure).toHaveBeenCalledTimes(MAX_MEASURED_IMAGES);
    expect(sized.html.match(/width="4" height="3"/g)).toHaveLength(MAX_MEASURED_IMAGES);
  });

  it("shows a measured image at the width of the content family's sizes slot", () => {
    // SIZED_IMAGES spells IMAGE_SIZES.content's slot in Tailwind (lg is 1024 px); keep them equal.
    expect(IMAGE_SIZES.content).toBe("(min-width: 1024px) 66vw, 100vw");
    expect(SIZED_IMAGES).toContain("[&_img[data-fill]]:w-screen");
    expect(SIZED_IMAGES).toContain("lg:[&_img[data-fill]]:w-[66vw]");
  });
});
