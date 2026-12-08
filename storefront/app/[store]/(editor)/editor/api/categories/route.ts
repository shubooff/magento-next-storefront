import type { NextRequest } from "next/server";

import {
  editorApiError,
  editorApiJson,
  editorApiSession,
  pageNumber,
  searchText,
} from "@/lib/cms/editor-api";
import { fetchPickerCategories } from "@/lib/cms/operations";

// The category picker's search (spec 04, section 4.5): `?q=<text>&page=<n>`, categories whose name
// matches, in the session's store, uncached.

export async function GET(request: NextRequest): Promise<Response> {
  const session = await editorApiSession();
  if (!session) return editorApiError("expired");
  const query = searchText(request.nextUrl.searchParams.get("q"));
  const page = pageNumber(request.nextUrl.searchParams.get("page"));
  if (query === null || page === null) return editorApiError("invalid");
  try {
    return editorApiJson(await fetchPickerCategories(session.store, query, page));
  } catch (error) {
    console.error("editor api: category search failed", { error: String(error) });
    return editorApiError("failed");
  }
}
