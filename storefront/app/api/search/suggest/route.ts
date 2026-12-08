import type { NextRequest } from "next/server";

import { MagentoUnavailable } from "@/lib/magento/magento";
import { fetchSuggestions } from "@/lib/search/operations";
import { isSearchable, noSuggestions, QUERY_PARAM, suggestQuery } from "@/lib/search/request";
import { storeFromHost } from "@/lib/store/request";

// Search autocomplete (spec 03, section 5): cached at the CDN for a minute, not in Next.js's data
// cache. A query under the minimum length never reaches Magento; a failure is never cached.

const CACHED = { "cache-control": "public, s-maxage=60" };
const NOT_CACHED = { "cache-control": "no-store" };

export async function GET(request: NextRequest): Promise<Response> {
  const query = suggestQuery(request.nextUrl.searchParams.get(QUERY_PARAM));
  if (!isSearchable(query)) return Response.json(noSuggestions(query), { headers: CACHED });

  const store = storeFromHost(request.headers.get("host"));
  try {
    return Response.json(await fetchSuggestions(store, query), { headers: CACHED });
  } catch (error) {
    if (!(error instanceof MagentoUnavailable)) {
      console.error("search suggest: Magento request failed", { store: store.code, error });
    }
    return Response.json(noSuggestions(query), { headers: NOT_CACHED });
  }
}
