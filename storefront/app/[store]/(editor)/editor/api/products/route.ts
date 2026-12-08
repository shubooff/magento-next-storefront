import type { NextRequest } from "next/server";

import {
  editorApiError,
  editorApiJson,
  editorApiSession,
  pageNumber,
  searchText,
} from "@/lib/cms/editor-api";
import { fetchPickerProducts } from "@/lib/cms/operations";
import { MIN_QUERY_LENGTH } from "@/lib/search/request";

// The product picker's search (spec 04, section 4.5): `?q=<text>&page=<n>`, Magento's product search
// in the session's store, uncached.

export async function GET(request: NextRequest): Promise<Response> {
  const session = await editorApiSession();
  if (!session) return editorApiError("expired");
  const query = searchText(request.nextUrl.searchParams.get("q"), MIN_QUERY_LENGTH);
  const page = pageNumber(request.nextUrl.searchParams.get("page"));
  if (query === null || page === null) return editorApiError("invalid");
  try {
    return editorApiJson(await fetchPickerProducts(session.store, query, page));
  } catch (error) {
    console.error("editor api: product search failed", { error: String(error) });
    return editorApiError("failed");
  }
}
