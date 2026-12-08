import type { NextRequest } from "next/server";

import { MAX_CATEGORY_REFS } from "@/blocks/fields/schema";
import { editorApiError, editorApiJson, editorApiSession } from "@/lib/cms/editor-api";
import { fetchCategoryTilesByUid } from "@/lib/cms/operations";

// The categories a block references (spec 04, sections 4.5 and 6): `?uid=A&uid=B…`, at most 48.
// Answers `{ items: CategoryTile[], missing: string[] }`: the categories Magento shows in the
// session's store, in the order asked, with their name, path and image, and the uids it does not.
// The category blocks' editor renders use it.

export async function GET(request: NextRequest): Promise<Response> {
  const session = await editorApiSession();
  if (!session) return editorApiError("expired");
  const uids = [...new Set(request.nextUrl.searchParams.getAll("uid"))];
  if (
    uids.length === 0 ||
    uids.length > MAX_CATEGORY_REFS ||
    uids.some((uid) => uid.length === 0 || uid.length > 64)
  ) {
    return editorApiError("invalid");
  }
  try {
    const items = await fetchCategoryTilesByUid(session.store, uids);
    const found = new Set(items.map((item) => item.uid));
    return editorApiJson({ items, missing: uids.filter((uid) => !found.has(uid)) });
  } catch (error) {
    console.error("editor api: category lookup failed", { error: String(error) });
    return editorApiError("failed");
  }
}
