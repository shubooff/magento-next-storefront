import "server-only";

import { imageSize, MORE, type ImageSize } from "@/lib/html/image-size";

/** The most of a file read for its size: a JPEG's metadata can come before its frame header. */
export const MAX_HEADER_BYTES = 256 * 1024;
/** How long one image may take; the caller's deadline (`signal`) may end it sooner. */
export const MEASURE_TIMEOUT_MS = 3000;

/** The image's file could not be read now (an outage, a timeout): measuring again may succeed. */
export class MeasureFailed extends Error {
  override name = "MeasureFailed";
}

/**
 * An image's size from the start of its file (#335): a ranged GET of its media URL, read until its
 * header is complete, then cancelled, so a large file is not downloaded. Magento's `/media/` is
 * public: no origin secret is sent.
 * - The size, when the header is one `imageSize` reads.
 * - `null` when the file has no size to read, which measuring again will not change: a client error
 *   (404 included), a redirect (not followed), a header past `maxBytes`, a format it does not read.
 * - Throws `MeasureFailed` when it could not tell now: no answer, a server error, a timeout, or the
 *   caller's `signal` aborting first.
 */
export async function measureImage(
  url: string,
  {
    fetch: fetchImpl = fetch,
    maxBytes = MAX_HEADER_BYTES,
    timeoutMs = MEASURE_TIMEOUT_MS,
    signal,
  }: { fetch?: typeof fetch; maxBytes?: number; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<ImageSize | null> {
  const timeout = AbortSignal.timeout(timeoutMs);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await fetchImpl(url, {
      headers: { Range: `bytes=0-${maxBytes - 1}` },
      redirect: "manual",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.status >= 500) {
      await response.body?.cancel();
      throw new MeasureFailed(`status ${response.status}`);
    }
    if ((response.status !== 200 && response.status !== 206) || !response.body) {
      await response.body?.cancel();
      return null;
    }
    reader = response.body.getReader();
    let bytes = new Uint8Array(0);
    while (bytes.length < maxBytes) {
      const { done, value } = await reader.read();
      if (done) return orNull(imageSize(bytes));
      const joined = new Uint8Array(bytes.length + value.length);
      joined.set(bytes);
      joined.set(value, bytes.length);
      bytes = joined;
      const size = imageSize(bytes);
      if (size !== MORE) return size ?? null;
    }
    return null;
  } catch (error) {
    if (error instanceof MeasureFailed) throw error;
    throw new MeasureFailed(error instanceof Error ? error.name : "failed", { cause: error });
  } finally {
    await reader?.cancel().catch(() => {});
  }
}

function orNull(size: ImageSize | typeof MORE | undefined): ImageSize | null {
  return size === MORE || size === undefined ? null : size;
}
