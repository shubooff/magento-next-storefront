import "server-only";

import { env } from "@/lib/config/env";
import type { StoreContext } from "@/lib/store/request";

import { samplePath } from "./request";
import type { SampleFile } from "./request";

// Magento's sample files (D-145): a GET of Magento's own download controller with the origin
// secret, outside any cache. The answer's body is streamed to the browser as it arrives, so a file
// of any size passes without being held in memory (and Vercel's 4.5 MB limit on a response that is
// not streamed does not apply). The file is asked for uncompressed: `fetch` would decompress a
// compressed answer but report its compressed length, and a text, SVG or HTML sample is compressed by
// Varnish or nginx when asked. Magento's download controller is a frontend controller, which reads the
// store view from `___store`, not from the `Store` header GraphQL takes.

/** How long Magento may take to start answering; the body then streams without a limit. */
const TIMEOUT_MS = 10_000;

/** Magento's answer: the file, or why there is none. */
export type SampleAnswer =
  | {
      readonly kind: "file";
      readonly body: ReadableStream<Uint8Array>;
      readonly contentType: string;
      readonly contentLength: string | null;
      readonly contentDisposition: string | null;
    }
  | { readonly kind: "missing" }
  | { readonly kind: "unavailable" };

/**
 * Asks Magento for a sample file. Magento answers a sample it does not have (or one of a product
 * not for sale) with a redirect and a notice in its session, so anything but a 200 with a body is
 * `missing`; no answer, or a 5xx, is `unavailable`.
 */
export async function fetchSampleFile(
  store: StoreContext,
  sample: SampleFile,
): Promise<SampleAnswer> {
  const origin = env.magentoOrigin;
  if (!origin) return { kind: "unavailable" };
  const headers = new Headers({ "Accept-Encoding": "identity" });
  if (env.originSecret) headers.set("X-Origin-Secret", env.originSecret);
  const url = new URL(samplePath(sample), origin);
  url.searchParams.set("___store", store.code);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    // Manual: a redirect would carry the origin secret to wherever it points.
    response = await fetch(url, {
      headers,
      redirect: "manual",
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    return { kind: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
  if (response.status >= 500) {
    await response.body?.cancel();
    return { kind: "unavailable" };
  }
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    return { kind: "missing" };
  }
  return {
    kind: "file",
    body: response.body,
    contentType: response.headers.get("content-type") || "application/octet-stream",
    // A body Magento compressed all the same arrives decompressed: its length is not the one sent.
    contentLength: encoded(response.headers) ? null : response.headers.get("content-length"),
    contentDisposition: response.headers.get("content-disposition"),
  };
}

function encoded(headers: Headers): boolean {
  const encoding = headers.get("content-encoding")?.trim().toLowerCase();
  return Boolean(encoding) && encoding !== "identity";
}
