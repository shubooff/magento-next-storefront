import { isNotFoundError } from "@/lib/magento/not-found";
import { isUnavailableError } from "@/components/shell/unavailable-digest";

const RETRY_AFTER_SECONDS = "60";

/**
 * Runs a sitemap handler: a missing shard answers 404 and an unreachable Magento 503, so a crawler
 * retries later instead of reading an empty sitemap.
 */
export async function sitemapResponse(build: () => Promise<Response>): Promise<Response> {
  try {
    return await build();
  } catch (error) {
    if (isNotFoundError(error)) return new Response("Not found\n", { status: 404 });
    if (isUnavailableError(error)) {
      return new Response("Service unavailable\n", {
        status: 503,
        headers: { "Cache-Control": "no-store", "Retry-After": RETRY_AFTER_SECONDS },
      });
    }
    throw error;
  }
}
