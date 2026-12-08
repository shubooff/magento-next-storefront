import "server-only";

import type { PublishedContent } from "@/lib/cms/types";

// What the `fetch*` operations make of a CMS page's or block's published tree (spec 04, section 3.2),
// shared by the CMS, catalogue and product reads. Magento's HTML `content` is never read: the shop
// shows CMS content only from its published tree (D-114).

/** A published tree from Magento's `blocks_json` and `blocks_version`; null when there is none. */
export function publishedContent(
  json: string | null | undefined,
  version: number | null | undefined,
): PublishedContent | null {
  return json ? { json, schemaVersion: version ?? 1 } : null;
}
